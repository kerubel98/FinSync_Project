import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { AddressInfo } from "node:net";
import { randomUUID } from "node:crypto";
import { server, repo } from "./main";
import { Pool } from "pg";

function request(
  app: http.Server,
  method: string,
  path: string,
  body?: any
): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const addr = app.address() as AddressInfo;
    const data = body ? JSON.stringify(body) : undefined;
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port: addr.port,
        path,
        method,
        headers: {
          "Content-Type": "application/json",
          ...(data ? { "Content-Length": Buffer.byteLength(data) } : {}),
        },
      },
      (res) => {
        let resBody = "";
        res.on("data", (chunk) => { resBody += chunk; });
        res.on("end", () => {
          let parsed;
          try {
            parsed = JSON.parse(resBody);
          } catch {
            parsed = resBody;
          }
          resolve({ status: res.statusCode ?? 0, body: parsed });
        });
      }
    );
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
  });
}

test("merchant-service HTTP API Endpoints", async (t) => {
  const pool = new Pool({
    host: "localhost",
    port: 5433,
    database: "finsync",
    user: "finsync",
    password: "finsync_dev_only",
  });

  const testOwnerId = randomUUID();
  const testCashierId = randomUUID();

  // Seed user accounts in users table
  await pool.query(
    `INSERT INTO users (user_id, national_id_hash, phone, kyc_status, roles)
     VALUES ($1, $2, $3, 'VERIFIED', ARRAY['MERCHANT']),
            ($4, $5, $6, 'VERIFIED', ARRAY['CASHIER'])`,
    [
      testOwnerId,
      `hash-api-owner-${Date.now()}`,
      `+251933${Date.now().toString().slice(-6)}`,
      testCashierId,
      `hash-api-cashier-${Date.now()}`,
      `+251944${Date.now().toString().slice(-6)}`,
    ]
  );

  await new Promise<void>((resolve) => server.listen(0, resolve));

  let merchantId: string;
  let cashierId: string;

  await t.test("GET /health", async () => {
    const res = await request(server, "GET", "/health");
    assert.equal(res.status, 200);
    assert.equal(res.body.status, "UP");
    assert.equal(res.body.service, "merchant-service");
  });

  await t.test("POST /api/v1/merchants registers merchant and accounts", async () => {
    const res = await request(server, "POST", "/api/v1/merchants", {
      ownerUserId: testOwnerId,
      tin: `TIN-API-${Date.now().toString().slice(-6)}`,
      kind: "PHYSICAL",
      accounts: [
        { accountId: `acc-cbe-${Date.now()}`, bankCode: "CBE", maskedNumber: "****9999" },
      ],
    });
    assert.equal(res.status, 201);
    assert.ok(res.body.merchantId);
    assert.equal(res.body.authStatus, "AUTHORIZED");
    merchantId = res.body.merchantId;
  });

  await t.test("GET /api/v1/merchants/:id retrieves merchant profile", async () => {
    const res = await request(server, "GET", `/api/v1/merchants/${merchantId}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.merchantId, merchantId);
    assert.equal(res.body.canSell, true);
  });

  await t.test("POST /api/v1/merchants/:id/cashiers onboards eligible cashier", async () => {
    const res = await request(server, "POST", `/api/v1/merchants/${merchantId}/cashiers`, {
      userId: testCashierId,
    });
    assert.equal(res.status, 201);
    assert.ok(res.body.cashierId);
    assert.equal(res.body.active, true);
    cashierId = res.body.cashierId;
  });

  await t.test("POST /api/v1/merchants/:id/cashiers blocks fraudulent conflicting owner", async () => {
    // Owner of another business cannot be a cashier here
    const res = await request(server, "POST", `/api/v1/merchants/${merchantId}/cashiers`, {
      userId: testOwnerId,
    });
    // Since testOwnerId owns this merchant, they can be cashier here, but if they try another merchant...
    // Let's create another merchant first
    const otherOwnerId = randomUUID();
    await pool.query(
      `INSERT INTO users (user_id, national_id_hash, phone, kyc_status, roles)
       VALUES ($1, $2, $3, 'VERIFIED', ARRAY['MERCHANT'])`,
      [otherOwnerId, `hash-other-${Date.now()}`, `+251955${Date.now().toString().slice(-6)}`]
    );
    const m2Res = await request(server, "POST", "/api/v1/merchants", {
      ownerUserId: otherOwnerId,
      tin: `TIN-OTHER-${Date.now().toString().slice(-6)}`,
      kind: "PHYSICAL",
    });

    const conflictRes = await request(server, "POST", `/api/v1/merchants/${m2Res.body.merchantId}/cashiers`, {
      userId: testOwnerId,
    });
    assert.equal(conflictRes.status, 403);
    assert.ok(conflictRes.body.error.includes("unrelated to this merchant"));
  });

  await t.test("POST /api/v1/merchants/:id/inventory and GET price lookup", async () => {
    const addRes = await request(server, "POST", `/api/v1/merchants/${merchantId}/inventory`, {
      itemId: "item-espresso",
      name: "Single Espresso",
      price: 90,
      stock: 200,
    });
    assert.equal(addRes.status, 201);

    const lookupRes = await request(server, "GET", `/api/v1/merchants/${merchantId}/inventory/item-espresso`);
    assert.equal(lookupRes.status, 200);
    assert.equal(lookupRes.body.name, "Single Espresso");
    assert.equal(lookupRes.body.price, 90);
  });

  await t.test("PUT /api/v1/merchants/:id/governance updates policy preset", async () => {
    const govRes = await request(server, "PUT", `/api/v1/merchants/${merchantId}/governance`, {
      preset: "loose",
      changedBy: "owner-admin",
    });
    assert.equal(govRes.status, 200);
    assert.equal(govRes.body.qrTtlSeconds, 600);
  });

  await t.test("Till Session Lifecycle: Open -> Cash/QR Sales -> Cash Drop -> Close & Balanced Reconciliation", async () => {
    // 1. Open Till Session with 500 ETB float
    const openRes = await request(server, "POST", `/api/v1/merchants/${merchantId}/tills/open`, {
      cashierId,
      registerId: "REG-01",
      openingFloat: 500,
    });
    assert.equal(openRes.status, 201);
    assert.equal(openRes.body.status, "OPEN");
    assert.equal(openRes.body.openingFloat, 500);
    const sessionId = openRes.body.sessionId;

    // 2. Duplicate open on same register must fail (409 Conflict)
    const dupRes = await request(server, "POST", `/api/v1/merchants/${merchantId}/tills/open`, {
      cashierId,
      registerId: "REG-01",
      openingFloat: 200,
    });
    assert.equal(dupRes.status, 409);

    // 3. Record Cash Sale (350 ETB)
    const cashSaleRes = await request(server, "POST", `/api/v1/merchants/${merchantId}/tills/${sessionId}/transactions`, {
      type: "CASH_SALE",
      amount: 350,
      reference: "REC-1001",
    });
    assert.equal(cashSaleRes.status, 201);
    assert.equal(cashSaleRes.body.session.cashSales, 350);
    assert.equal(cashSaleRes.body.session.expectedCash, 850); // 500 + 350

    // 4. Record QR Sale (600 ETB)
    const qrSaleRes = await request(server, "POST", `/api/v1/merchants/${merchantId}/tills/${sessionId}/transactions`, {
      type: "QR_SALE",
      amount: 600,
      reference: "pay-req-999",
    });
    assert.equal(qrSaleRes.status, 201);
    assert.equal(qrSaleRes.body.session.qrSales, 600);
    assert.equal(qrSaleRes.body.session.expectedCash, 850); // QR doesn't change drawer cash

    // 5. Record Cash Drop (300 ETB)
    const dropRes = await request(server, "POST", `/api/v1/merchants/${merchantId}/tills/${sessionId}/transactions`, {
      type: "CASH_DROP",
      amount: 300,
      reason: "Deposit to store vault",
    });
    assert.equal(dropRes.status, 201);
    assert.equal(dropRes.body.session.cashDrops, 300);
    assert.equal(dropRes.body.session.expectedCash, 550); // 850 - 300 = 550

    // 6. Query Active Till Session on Register
    const activeRes = await request(server, "GET", `/api/v1/merchants/${merchantId}/tills/active/REG-01`);
    assert.equal(activeRes.status, 200);
    assert.equal(activeRes.body.sessionId, sessionId);
    assert.equal(activeRes.body.expectedCash, 550);

    // 7. Close Till Session with Exact Counted Cash (550 ETB) -> BALANCED
    const closeRes = await request(server, "POST", `/api/v1/merchants/${merchantId}/tills/close`, {
      sessionId,
      countedCash: 550,
      notes: "Balanced shift close by cashier",
    });
    assert.equal(closeRes.status, 200);
    assert.equal(closeRes.body.status, "BALANCED");
    assert.equal(closeRes.body.cashVariance, 0);
    assert.equal(closeRes.body.expectedCash, 550);
    assert.equal(closeRes.body.countedCash, 550);

    // 8. Confirm register is now closed
    const postCloseRes = await request(server, "GET", `/api/v1/merchants/${merchantId}/tills/active/REG-01`);
    assert.equal(postCloseRes.status, 404);
  });

  await new Promise<void>((resolve) => server.close(() => resolve()));
  await repo.close();
  await pool.end();
});
