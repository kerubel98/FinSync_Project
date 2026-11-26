import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { AddressInfo } from "node:net";
import { randomUUID } from "node:crypto";
import { server, repo, deliveryQr } from "./main";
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

test("delivery-service HTTP API Endpoints", async (t) => {
  const pool = new Pool({
    host: "localhost",
    port: 5433,
    database: "finsync",
    user: "finsync",
    password: "finsync_dev_only",
  });

  const payerId = randomUUID();
  const merchantId = randomUUID();

  await pool.query(
    `INSERT INTO users (user_id, national_id_hash, phone, kyc_status, roles)
     VALUES ($1, $2, $3, 'VERIFIED', ARRAY['PAYER']),
            ($4, $5, $6, 'VERIFIED', ARRAY['MERCHANT'])`,
    [
      payerId,
      `hash-api-del-${randomUUID()}`,
      `+2519${Math.floor(10000000 + Math.random() * 90000000)}`,
      merchantId,
      `hash-api-merch-${randomUUID()}`,
      `+2519${Math.floor(10000000 + Math.random() * 90000000)}`,
    ]
  );
  await pool.query(
    `INSERT INTO merchants (merchant_id, owner_user_id, tin, kind, auth_status)
     VALUES ($1, $2, $3, 'PHYSICAL', 'AUTHORIZED')`,
    [merchantId, merchantId, `TIN-API-DEL-${randomUUID().slice(0, 8)}`]
  );

  await new Promise<void>((resolve) => server.listen(0, resolve));
  let orderId: string;
  let qrToken: string;

  await t.test("GET /health", async () => {
    const res = await request(server, "GET", "/health");
    assert.equal(res.status, 200);
    assert.equal(res.body.status, "UP");
    assert.equal(res.body.service, "delivery-service");
  });

  await t.test("POST /api/v1/deliveries creates order with fund lock", async () => {
    const res = await request(server, "POST", "/api/v1/deliveries", {
      payerId,
      merchantId,
      fees: { itemTotal: 800, deliveryFee: 120, serviceFee: 40 },
      destination: { lat: 9.03, lng: 38.74 },
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.status, "FUNDS_LOCKED");
    assert.equal(res.body.lockAmount, 960);
    orderId = res.body.orderId;
  });

  await t.test("POST /api/v1/deliveries/:id/merchant-confirm issues QR", async () => {
    const res = await request(server, "POST", `/api/v1/deliveries/${orderId}/merchant-confirm`);
    assert.equal(res.status, 200);
    assert.equal(res.body.status, "MERCHANT_CONFIRMED");
    assert.ok(res.body.qrToken);
    qrToken = res.body.qrToken;
  });

  await t.test("POST /api/v1/deliveries/:id/pickup assigns courier", async () => {
    const res = await request(server, "POST", `/api/v1/deliveries/${orderId}/pickup`, {
      providerId: "courier-abebe-01",
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.status, "PICKED_UP");
  });

  await t.test("POST /api/v1/deliveries/:id/scan blocks distant scan (> 100m)", async () => {
    // 5 km away
    const res = await request(server, "POST", `/api/v1/deliveries/${orderId}/scan`, {
      token: qrToken,
      payerId,
      gps: { lat: 9.10, lng: 38.74 },
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error, "Not at the delivery location");
  });

  await t.test("POST /api/v1/deliveries/:id/scan accepts nearby scan (at destination)", async () => {
    // Exact destination GPS
    const res = await request(server, "POST", `/api/v1/deliveries/${orderId}/scan`, {
      token: qrToken,
      payerId,
      gps: { lat: 9.03, lng: 38.74 },
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.status, "DELIVERED");
  });

  await t.test("POST /api/v1/deliveries/:id/settle executes multi-recipient split", async () => {
    const res = await request(server, "POST", `/api/v1/deliveries/${orderId}/settle`, {
      merchantAccountId: "acc-merch-cbe",
      providerAccountId: "acc-courier-cbe",
      platformAccountId: "acc-platform-cbe",
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.status, "SETTLED");
    assert.equal(res.body.splits.length, 3);
  });

  await new Promise<void>((resolve) => server.close(() => resolve()));
  await repo.close();
  await pool.end();
});
