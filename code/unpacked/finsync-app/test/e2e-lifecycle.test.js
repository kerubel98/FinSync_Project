const test = require("node:test");
const assert = require("node:assert/strict");
const { Pool } = require("pg");
const Redis = require("ioredis");

// Load compiled distribution classes from all microservice packages
const { User } = require("../services/user-service/dist/user");
const { PostgresUserRepository } = require("../services/user-service/dist/postgres-user.repository");
const { Merchant, MerchantAccount } = require("../services/merchant-service/dist/merchant");
const { Cashier, CashierEligibility } = require("../services/merchant-service/dist/cashier");
const { GovernancePolicy } = require("../services/merchant-service/dist/governance-policy");
const { InventoryItem } = require("../services/merchant-service/dist/inventory");
const { PostgresMerchantRepository } = require("../services/merchant-service/dist/postgres-merchant.repository");
const { PaymentRequest, Role } = require("../services/payment-service/dist/payment-request");
const { AsymmetricQRTokenService, RedisNonceStore } = require("../services/payment-service/dist/asymmetric-token-service");
const { PostgresPaymentRepository } = require("../services/payment-service/dist/postgres-payment.repository");
const { EthSwitchGateway } = require("../services/bank-gateway-service/dist/ethswitch-gateway");
const { PostgresJournalRepository } = require("../services/ledger-service/dist/postgres-journal.repository");
const { TransactionalOutboxWorker } = require("../services/payment-service/dist/outbox-worker");

test("FinSync Phase 0 — Full End-to-End System Lifecycle", async () => {
  const pgPort = 5433;
  const redisPort = 6379;
  const kafkaBroker = "localhost:9092";

  const pool = new Pool({
    host: "localhost",
    port: pgPort,
    database: "finsync",
    user: "finsync",
    password: "finsync_dev_only",
  });

  const redis = new Redis({ host: "localhost", port: redisPort });
  const userRepo = new PostgresUserRepository({ port: pgPort });
  const merchantRepo = new PostgresMerchantRepository({ port: pgPort });
  const paymentRepo = new PostgresPaymentRepository({ port: pgPort });
  const ledgerRepo = new PostgresJournalRepository({ port: pgPort });
  const outboxWorker = new TransactionalOutboxWorker({ pgPort, kafkaBroker });

  const ecKeys = AsymmetricQRTokenService.generateECKeyPair();
  const redisNonceStore = new RedisNonceStore();
  const qrService = new AsymmetricQRTokenService(ecKeys, redisNonceStore);
  const ethswitch = new EthSwitchGateway({ mode: "SIMULATED_SANDBOX", splitStrategy: "NATIVE" });

  try {
    // ---------------------------------------------------------
    // 1. Identity & KYC Setup
    // ---------------------------------------------------------
    const payerPhone = `+251911${Date.now().toString().slice(-6)}`;
    const payerNatId = `ET-NAT-${Date.now()}`;
    const payer = User.register(payerNatId, payerPhone);
    payer.kycStatus = "VERIFIED";
    await userRepo.save(payer);

    const ownerPhone = `+251922${Date.now().toString().slice(-6)}`;
    const owner = User.register(`ET-OWNER-${Date.now()}`, ownerPhone);
    owner.addRole("MERCHANT");
    await userRepo.save(owner);

    const cashierUser = User.register(`ET-CASHIER-${Date.now()}`, `+251933${Date.now().toString().slice(-6)}`);
    cashierUser.addRole("COMMON_USER");
    await userRepo.save(cashierUser);

    // ---------------------------------------------------------
    // 2. Merchant & Governance Registration
    // ---------------------------------------------------------
    const tin = `TIN-${Date.now().toString().slice(-6)}`;
    const merchant = new Merchant(owner.userId, tin, "PHYSICAL");
    const settlementAccountId = `acc-cbe-${Date.now()}`;
    merchant.addAccount(new MerchantAccount(settlementAccountId, "CBE", "****7720"));
    merchant.authorize(true);
    await merchantRepo.saveMerchant(merchant);

    // Cashier onboarding & anti-collusion validation
    const eligibility = new CashierEligibility(merchantRepo);
    const eligCheck = await eligibility.check(cashierUser.userId, merchant);
    assert.equal(eligCheck.eligible, true, "Cashier without conflicting business must be eligible");

    const cashier = new Cashier(cashierUser.userId, merchant.merchantId);
    await merchantRepo.saveCashier(cashier);

    // Governance policy (Strict preset: carts allowed, threshold 0, QR TTL = 120s)
    const policy = GovernancePolicy.strict();
    await merchantRepo.saveGovernancePolicy(merchant.merchantId, policy, "owner-setup");

    // Populate catalog (Authority of Price)
    const item1 = new InventoryItem("teff-flour", merchant.merchantId, "Grade A Teff Flour", 1800, 50);
    const item2 = new InventoryItem("cooking-oil", merchant.merchantId, "Sunflower Oil 5L", 950, 40);
    await merchantRepo.saveInventoryItem(item1);
    await merchantRepo.saveInventoryItem(item2);

    // Verify prices can only come from inventory
    const price1 = await merchantRepo.lookupInventory(merchant.merchantId, "teff-flour");
    const price2 = await merchantRepo.lookupInventory(merchant.merchantId, "cooking-oil");
    assert.equal(price1?.price, 1800);
    assert.equal(price2?.price, 950);

    // ---------------------------------------------------------
    // 3. Create Cart & Payment Request
    // ---------------------------------------------------------
    const priceSource = {
      lookup: (mId, iId) => {
        if (iId === "teff-flour") return { name: "Grade A Teff Flour", price: 1800 };
        if (iId === "cooking-oil") return { name: "Sunflower Oil 5L", price: 950 };
        return undefined;
      },
    };

    const pr = PaymentRequest.create({
      merchantId: merchant.merchantId,
      destinationAccountId: settlementAccountId,
      registeredAccountIds: merchant.registeredAccountIds(),
      createdBy: { role: "CASHIER", id: cashier.cashierId },
      mode: "CART",
      items: [
        { itemId: "teff-flour", qty: 1 },
        { itemId: "cooking-oil", qty: 1 },
      ],
      prices: priceSource,
    });

    assert.equal(pr.total, 2750, "Cart total must be 1800 + 950 = 2750 ETB");
    assert.equal(pr.status, "DRAFT");
    pr.submitForApproval();
    assert.equal(pr.status, "PENDING_APPROVAL");
    await paymentRepo.save(pr);

    // ---------------------------------------------------------
    // 4. Initial Double-Entry Ledger Booking (Receivable & Sales)
    // ---------------------------------------------------------
    const merchantJournalId = await ledgerRepo.getOrCreateJournal(merchant.merchantId, "MERCHANT");
    const cashierJournalId = await ledgerRepo.getOrCreateJournal(cashier.cashierId, "CASHIER");

    await ledgerRepo.postEntry(merchantJournalId, pr.paymentId, [
      { account: "RECEIVABLE", debit: pr.total },
      { account: "SALES", credit: pr.total },
    ]);
    await ledgerRepo.postEntry(cashierJournalId, pr.paymentId, [
      { account: "PENDING_COLLECTION", debit: pr.total },
      { account: "DUE_TO_MERCHANT", credit: pr.total },
    ]);

    // Verify initial balances
    const initialReceivable = await ledgerRepo.balance(merchantJournalId, "RECEIVABLE");
    const initialSales = await ledgerRepo.balance(merchantJournalId, "SALES");
    assert.equal(initialReceivable, 2750);
    assert.equal(initialSales, -2750);

    // ---------------------------------------------------------
    // 5. Merchant Approves Cart & Generates Asymmetric ECDSA QR Token
    // ---------------------------------------------------------
    const tokenData = qrService.issuePaymentToken(pr.paymentId, merchant.merchantId, policy.qrTtlSeconds());
    pr.approve("MERCHANT", tokenData);
    await paymentRepo.save(pr);

    // ---------------------------------------------------------
    // 6. Mobile Scan, Offline Verification & Nonce Burn
    // ---------------------------------------------------------
    const verifyResult = qrService.validate(tokenData.token);
    assert.equal(verifyResult.valid, true);
    assert.equal(verifyResult.payload.ref, pr.paymentId);

    // Replay Attack Test: Attempting to scan again must fail
    const replayResult = qrService.validate(tokenData.token);
    assert.equal(replayResult.valid, false, "Replay of burned nonce must fail");
    assert.equal(replayResult.reason, "REPLAYED");

    // ---------------------------------------------------------
    // 7. Bank-to-Bank Push Settlement via EthSwitch
    // ---------------------------------------------------------
    const payerAccountRef = "payer-acc-cbe-5510";
    ethswitch.fundAccount(payerAccountRef, 10000); // 10,000 ETB starting balance

    const ethswitchRes = await ethswitch.pay(
      payerAccountRef,
      settlementAccountId,
      pr.total,
      pr.paymentId
    );
    assert.equal(ethswitchRes.ok, true);
    assert.ok(ethswitchRes.railRef);

    pr.markPaid(payer.userId, payerAccountRef);
    pr.markSettled();
    await paymentRepo.save(pr);

    // ---------------------------------------------------------
    // 8. Ledger Settlement Postings (Bank debited, Receivable cleared, Cashier nets to 0)
    // ---------------------------------------------------------
    await ledgerRepo.postEntry(merchantJournalId, pr.paymentId, [
      { account: "BANK", debit: pr.total },
      { account: "RECEIVABLE", credit: pr.total },
    ]);
    await ledgerRepo.postEntry(cashierJournalId, pr.paymentId, [
      { account: "DUE_TO_MERCHANT", debit: pr.total },
      { account: "PENDING_COLLECTION", credit: pr.total },
    ]);

    // Verify final balanced ledger state
    const finalBank = await ledgerRepo.balance(merchantJournalId, "BANK");
    const finalReceivable = await ledgerRepo.balance(merchantJournalId, "RECEIVABLE");
    const finalSales = await ledgerRepo.balance(merchantJournalId, "SALES");
    const cashierPending = await ledgerRepo.balance(cashierJournalId, "PENDING_COLLECTION");
    const cashierDue = await ledgerRepo.balance(cashierJournalId, "DUE_TO_MERCHANT");

    assert.equal(finalBank, 2750, "Merchant BANK balance must be 2750 ETB");
    assert.equal(finalReceivable, 0, "RECEIVABLE balance must be cleared to 0");
    assert.equal(finalSales, -2750, "SALES credit balance must be -2750 ETB");
    assert.equal(cashierPending, 0, "Cashier PENDING_COLLECTION must net to 0");
    assert.equal(cashierDue, 0, "Cashier DUE_TO_MERCHANT must net to 0");

    // ---------------------------------------------------------
    // 9. Process Kafka Transactional Outbox
    // ---------------------------------------------------------
    const publishedCount = await outboxWorker.processBatch(50);
    assert.ok(publishedCount >= 1, "Transactional outbox events must be streamed to Kafka");

    // Verify outbox rows have published_at timestamp
    const outboxCheck = await pool.query(
      `SELECT outbox_id, aggregate_type, aggregate_id, event_type, published_at
       FROM outbox_events WHERE aggregate_id = $1`,
      [pr.paymentId]
    );
    assert.ok(outboxCheck.rows.length >= 1);
    for (const row of outboxCheck.rows) {
      assert.ok(row.published_at !== null, "All outbox events for payment must be marked published");
    }
  } finally {
    // Teardown
    await userRepo.close();
    await merchantRepo.close();
    await paymentRepo.close();
    await ledgerRepo.close();
    await outboxWorker.stop();
    redis.disconnect();
    await pool.end();
  }
});
