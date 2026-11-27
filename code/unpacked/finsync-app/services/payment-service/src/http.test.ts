import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { server, asymmetricQR, dbPool, paymentRepo } from "./main";

test("payment-service HTTP API - Complete Invariant-Enforced Payment Lifecycle", async () => {
  const pool = new Pool({
    host: process.env.PGHOST ?? "localhost",
    port: Number(process.env.PGPORT ?? 5433),
    database: process.env.PGDATABASE ?? "finsync",
    user: process.env.PGUSER ?? "finsync",
    password: process.env.PGPASSWORD ?? "finsync_dev_only",
  });

  const testOwnerId = randomUUID();
  const authMerchantId = randomUUID();
  const pendingMerchantId = randomUUID();
  const otherMerchantId = randomUUID();
  const testAccId = `test-acc-${Date.now()}`;
  const testTin1 = `TIN-TEST-${Date.now()}-1`;
  const testTin2 = `TIN-TEST-${Date.now()}-2`;
  const testTin3 = `TIN-TEST-${Date.now()}-3`;

  // Seed test owner and merchants directly into PostgreSQL (INV-2, INV-3, AUD-PLAT-022, AUD-PLAT-024)
  await pool.query(
    `INSERT INTO users (user_id, national_id_hash, phone, kyc_status)
     VALUES ($1, $2, $3, 'VERIFIED')`,
    [testOwnerId, `hash-${Date.now()}`, `+2519${Date.now().toString().slice(-8)}`]
  );

  await pool.query(
    `INSERT INTO merchants (merchant_id, owner_user_id, tin, kind, auth_status)
     VALUES ($1, $2, $3, 'PHYSICAL', 'AUTHORIZED')`,
    [authMerchantId, testOwnerId, testTin1]
  );
  await pool.query(
    `INSERT INTO merchant_accounts (account_id, merchant_id, bank_code, masked_number)
     VALUES ($1, $2, 'CBE', '****1111')`,
    [testAccId, authMerchantId]
  );
  await pool.query(
    `INSERT INTO inventory_items (merchant_id, item_id, name, price)
     VALUES ($1, 'item-coffee', 'Ethiopian Yirgacheffe Coffee', 150),
            ($1, 'item-tea', 'Spiced Tea', 50)`,
    [authMerchantId]
  );

  await pool.query(
    `INSERT INTO merchants (merchant_id, owner_user_id, tin, kind, auth_status)
     VALUES ($1, $2, $3, 'PHYSICAL', 'PENDING')`,
    [pendingMerchantId, testOwnerId, testTin2]
  );
  await pool.query(
    `INSERT INTO merchant_accounts (account_id, merchant_id, bank_code, masked_number)
     VALUES ($1, $2, 'CBE', '****2222')`,
    [`pending-acc-${Date.now()}`, pendingMerchantId]
  );

  await pool.query(
    `INSERT INTO merchants (merchant_id, owner_user_id, tin, kind, auth_status)
     VALUES ($1, $2, $3, 'PHYSICAL', 'AUTHORIZED')`,
    [otherMerchantId, testOwnerId, testTin3]
  );

  await new Promise<void>((resolve) => server.listen(0, resolve));
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 3003;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Health & Public Key
    const health = await (await fetch(`${baseUrl}/health`)).json() as any;
    assert.equal(health.status, "UP");

    // 1b. OpenAPI JSON Spec and Swagger UI
    const openApiResp = await fetch(`${baseUrl}/openapi.json`);
    assert.equal(openApiResp.status, 200);
    const spec = await openApiResp.json() as any;
    assert.equal(spec.openapi, "3.1.0");
    assert.ok(spec.paths["/api/v1/payments"]);
    assert.ok(spec.paths["/api/v1/merchants/{merchantId}/tills/open"]);

    const docsResp = await fetch(`${baseUrl}/docs`);
    assert.equal(docsResp.status, 200);
    const docsHtml = await docsResp.text();
    assert.ok(docsHtml.includes("SwaggerUIBundle"));

    const pkResp = await (await fetch(`${baseUrl}/api/v1/payments/public-key`)).json() as any;
    assert.equal(pkResp.algorithm, "ES256");
    assert.ok(pkResp.publicKeyPem.includes("BEGIN PUBLIC KEY"));

    // 2a. AUD-PLAT-024: Gated merchant authorization check (PENDING merchant rejected)
    const pendingResp = await fetch(`${baseUrl}/api/v1/payments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        merchantId: pendingMerchantId,
        destinationAccountId: `pending-acc-${Date.now()}`,
        createdBy: { role: "CASHIER", id: "cashier-hana" },
        mode: "CART",
        items: [{ itemId: "item-coffee", qty: 1 }],
      }),
    });
    assert.equal(pendingResp.status, 403, "PENDING merchant must be rejected with 403 Forbidden");
    const pendingErr = await pendingResp.json() as any;
    assert.ok(pendingErr.error.includes("Merchant authorization check failed"));

    // 2b. Non-existent merchant rejected
    const nonExistentResp = await fetch(`${baseUrl}/api/v1/payments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        merchantId: randomUUID(),
        destinationAccountId: testAccId,
        createdBy: { role: "CASHIER", id: "cashier-hana" },
        mode: "CART",
        items: [{ itemId: "item-coffee", qty: 1 }],
      }),
    });
    assert.equal(nonExistentResp.status, 404, "Non-existent merchant must be rejected with 404");

    // 2c. INV-2: Beneficiary lockdown (unregistered destination account rejected)
    const badDestResp = await fetch(`${baseUrl}/api/v1/payments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        merchantId: authMerchantId,
        destinationAccountId: "unauthorized-attacker-acc",
        createdBy: { role: "CASHIER", id: "cashier-hana" },
        mode: "CART",
        items: [{ itemId: "item-coffee", qty: 1 }],
      }),
    });
    assert.equal(badDestResp.status, 403, "Unregistered destination account must be rejected with 403");

    // 2d. INV-3 & AUD-PLAT-004: Unlisted item in catalog rejected (fail-closed, no mock fallback)
    const unlistedItemResp = await fetch(`${baseUrl}/api/v1/payments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        merchantId: authMerchantId,
        destinationAccountId: testAccId,
        createdBy: { role: "CASHIER", id: "cashier-hana" },
        mode: "CART",
        items: [{ itemId: "item-nonexistent-mystery", qty: 1 }],
      }),
    });
    assert.equal(unlistedItemResp.status, 400, "Unlisted item must fail closed with 400");
    const unlistedErr = await unlistedItemResp.json() as any;
    assert.ok(unlistedErr.error.includes("Item not listed in merchant catalog"));

    // 2e. Happy Path: Create Payment with dynamic database-backed pricing
    const createResp = await fetch(`${baseUrl}/api/v1/payments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        merchantId: authMerchantId,
        destinationAccountId: testAccId,
        createdBy: { role: "CASHIER", id: "cashier-hana" },
        mode: "CART",
        items: [
          { itemId: "item-coffee", qty: 2 }, // 2 * 150 = 300
          { itemId: "item-tea", qty: 1 }     // 1 * 50 = 50
        ]
      })
    });
    assert.equal(createResp.status, 201);
    const created = await createResp.json() as any;
    assert.equal(created.total, 350);
    assert.equal(created.status, "DRAFT");
    const paymentId = created.paymentId;

    // 3. Submit for approval
    const submitResp = await fetch(`${baseUrl}/api/v1/payments/${paymentId}/submit-approval`, { method: "POST" });
    assert.equal(submitResp.status, 200);
    const submitted = await submitResp.json() as any;
    assert.equal(submitted.status, "PENDING_APPROVAL");

    // 4. Merchant Approve -> Asymmetric QR issued
    const approveResp = await fetch(`${baseUrl}/api/v1/payments/${paymentId}/approve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "MERCHANT" })
    });
    assert.equal(approveResp.status, 200);
    const approved = await approveResp.json() as any;
    assert.equal(approved.status, "ISSUED");
    assert.ok(approved.qr.token);

    // 5. Validate QR token via API (Inspect preview without burning nonce)
    const valResp = await fetch(`${baseUrl}/api/v1/payments/validate-token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: approved.qr.token })
    });
    assert.equal(valResp.status, 200);
    const valData = await valResp.json() as any;
    assert.equal(valData.valid, true);
    assert.equal(valData.payload.ref, paymentId);
    assert.equal(valData.payload.mid, authMerchantId);

    // 6a. Attempting to pay without token must fail (INV-4)
    const noTokenPay = await fetch(`${baseUrl}/api/v1/payments/${paymentId}/pay`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ payerId: testOwnerId, bankAccountId: "payer-bank-acc-1" })
    });
    assert.equal(noTokenPay.status, 400, "Paying without QR token must be rejected");

    // 6b. AUD-PLAT-023: Attempting to pay with token issued for another merchant must fail
    const otherToken = asymmetricQR.issuePaymentToken(paymentId, otherMerchantId, 180);
    const crossMerchantPay = await fetch(`${baseUrl}/api/v1/payments/${paymentId}/pay`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        payerId: testOwnerId,
        bankAccountId: "payer-bank-acc-1",
        token: otherToken.token,
      }),
    });
    assert.equal(crossMerchantPay.status, 400, "Cross-merchant token must be rejected with 400");
    const crossErr = await crossMerchantPay.json() as any;
    assert.ok(crossErr.error.includes("does not match payment merchant"));

    // 6c. Pay payment with valid asymmetric QR token
    const payResp = await fetch(`${baseUrl}/api/v1/payments/${paymentId}/pay`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        payerId: testOwnerId,
        bankAccountId: "payer-bank-acc-1",
        token: approved.qr.token,
      })
    });
    assert.equal(payResp.status, 200);
    const paid = await payResp.json() as any;
    assert.equal(paid.status, "PAID");

    // 6d. Replay attack: attempting to pay again with already-burned token must fail (INV-4)
    const replayPay = await fetch(`${baseUrl}/api/v1/payments/${paymentId}/pay`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        payerId: testOwnerId,
        bankAccountId: "payer-bank-acc-1",
        token: approved.qr.token,
      })
    });
    assert.equal(replayPay.status, 400, "Replaying burned token must fail with REPLAYED");

    // 7. AUD-PLAT-009: Verify payment & non-duplicated lines are persisted in PostgreSQL
    const dbPr = await pool.query(`SELECT status, total FROM payment_requests WHERE payment_id = $1`, [paymentId]);
    assert.equal(dbPr.rows.length, 1);
    assert.equal(dbPr.rows[0].status, "PAID");
    const dbLines = await pool.query(`SELECT COUNT(*)::int AS cnt FROM payment_lines WHERE payment_id = $1`, [paymentId]);
    assert.equal(dbLines.rows[0].cnt, 2, "payment_lines must not duplicate across state transitions");
  } finally {
    await pool.end();
    await dbPool.end();
    await paymentRepo.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
