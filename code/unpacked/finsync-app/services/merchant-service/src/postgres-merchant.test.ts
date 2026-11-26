import test from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { PostgresMerchantRepository } from "./postgres-merchant.repository";
import { Merchant, MerchantAccount } from "./merchant";
import { Cashier, CashierEligibility } from "./cashier";
import { GovernancePolicy, ApprovalRule, CashierLimitRule } from "./governance-policy";
import { InventoryItem } from "./inventory";

test("PostgresMerchantRepository integration against live PostgreSQL", async (t) => {
  const repo = new PostgresMerchantRepository();
  const pool = new Pool({
    host: "localhost",
    port: 5433,
    database: "finsync",
    user: "finsync",
    password: "finsync_dev_only",
  });

  const testOwnerId = randomUUID();
  const testCashierUserId = randomUUID();
  const uniqueTin = `TIN-${Date.now().toString().slice(-6)}`;

  // Seed required user rows for FK constraint
  await pool.query(
    `INSERT INTO users (user_id, national_id_hash, phone, kyc_status, roles)
     VALUES ($1, $2, $3, 'VERIFIED', ARRAY['MERCHANT']),
            ($4, $5, $6, 'VERIFIED', ARRAY['CASHIER'])`,
    [
      testOwnerId,
      `hash-owner-${Date.now()}`,
      `+251911${Date.now().toString().slice(-6)}`,
      testCashierUserId,
      `hash-cashier-${Date.now()}`,
      `+251922${Date.now().toString().slice(-6)}`,
    ]
  );

  await t.test("save and retrieve merchant with accounts", async () => {
    const m = new Merchant(testOwnerId, uniqueTin, "PHYSICAL");
    m.addAccount(new MerchantAccount(`acc-${Date.now()}`, "CBE", "****1111"));
    m.authorize(true);

    await repo.saveMerchant(m);

    const fetched = await repo.findMerchantById(m.merchantId);
    assert.ok(fetched);
    assert.equal(fetched.merchantId, m.merchantId);
    assert.equal(fetched.tin, uniqueTin);
    assert.equal(fetched.authStatus, "AUTHORIZED");
    assert.equal(fetched.getAccounts().length, 1);
    assert.equal(fetched.getAccounts()[0].bankCode, "CBE");
  });

  await t.test("IOwnershipLookup and anti-collusion CashierEligibility", async () => {
    const owned = await repo.businessesOwnedBy(testOwnerId);
    assert.ok(owned.length >= 1);
    assert.equal(owned[0].tin, uniqueTin);

    const m = (await repo.findMerchantById(owned[0].merchantId))!;
    const eligibility = new CashierEligibility(repo);

    // Eligible because testCashierUserId does not own another business
    const check1 = await eligibility.check(testCashierUserId, m);
    assert.equal(check1.eligible, true);

    // If an owner tries to be cashier at an unrelated merchant, they are blocked
    const foreignMerchant = new Merchant(randomUUID(), `TIN-OTHER-${Date.now()}`, "PHYSICAL");
    const checkFraud = await eligibility.check(testOwnerId, foreignMerchant);
    assert.equal(checkFraud.eligible, false);
    assert.ok(checkFraud.reason?.includes("unrelated to this merchant"));
  });

  await t.test("save cashier and count active cashierships", async () => {
    const owned = await repo.businessesOwnedBy(testOwnerId);
    const cashier = new Cashier(testCashierUserId, owned[0].merchantId);

    await repo.saveCashier(cashier);

    const fetched = await repo.findCashierById(cashier.cashierId);
    assert.ok(fetched);
    assert.equal(fetched.cashierId, cashier.cashierId);
    assert.equal(fetched.active, true);

    const count = await repo.countActiveCashierships(testCashierUserId);
    assert.equal(count, 1);
  });

  await t.test("save governance policy and audit logging", async () => {
    const owned = await repo.businessesOwnedBy(testOwnerId);
    const policy = GovernancePolicy.strict();
    policy.change(new ApprovalRule(2500), "merchant-owner");

    await repo.saveGovernancePolicy(owned[0].merchantId, policy, "merchant-owner");

    const fetchedPolicy = await repo.findGovernancePolicy(owned[0].merchantId);
    assert.ok(fetchedPolicy);
    assert.equal(fetchedPolicy.qrTtlSeconds(), 120);

    // Verify audit log row exists
    const auditRes = await pool.query(
      `SELECT * FROM governance_audit_log WHERE merchant_id = $1`,
      [owned[0].merchantId]
    );
    assert.ok(auditRes.rows.length >= 1);
    assert.equal(auditRes.rows[0].changed_by, "merchant-owner");
  });

  await t.test("save inventory item and lookup pricing", async () => {
    const owned = await repo.businessesOwnedBy(testOwnerId);
    const item = new InventoryItem("item-coffee-special", owned[0].merchantId, "Special Roast", 220, 50);

    await repo.saveInventoryItem(item);

    const priceInfo = await repo.lookupInventory(owned[0].merchantId, "item-coffee-special");
    assert.ok(priceInfo);
    assert.equal(priceInfo.name, "Special Roast");
    assert.equal(priceInfo.price, 220);

    const notFound = await repo.lookupInventory(owned[0].merchantId, "non-existent-item");
    assert.equal(notFound, undefined);
  });

  // Cleanup
  await repo.close();
  await pool.end();
});
