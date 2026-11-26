import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { AddressInfo } from "node:net";
import { server, repo } from "./main";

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

test("ledger-service HTTP API Endpoints", async (t) => {
  await new Promise<void>((resolve) => server.listen(0, resolve));

  const merchantId = `m-${Date.now()}`;
  const cashierId = `c-${Date.now()}`;
  const paymentId = `p-${Date.now()}`;
  const amount = 500;

  await t.test("GET /health", async () => {
    const res = await request(server, "GET", "/health");
    assert.equal(res.status, 200);
    assert.equal(res.body.status, "UP");
    assert.equal(res.body.service, "ledger-service");
  });

  await t.test("POST /api/v1/ledger/postings records ASSIGNED event", async () => {
    const res = await request(server, "POST", "/api/v1/ledger/postings", {
      merchantId,
      cashierId,
      paymentId,
      amount,
      event: "ASSIGNED",
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.balanced, true);
    assert.ok(res.body.merchantEntryId);
    assert.ok(res.body.cashierEntryId);
  });

  await t.test("GET balances after assignment", async () => {
    const mRes = await request(server, "GET", `/api/v1/ledger/journals/${merchantId}/balances?ownerType=MERCHANT`);
    assert.equal(mRes.status, 200);
    assert.equal(mRes.body.balances.RECEIVABLE, 500);
    assert.equal(mRes.body.balances.SALES, -500); // Credit

    const cRes = await request(server, "GET", `/api/v1/ledger/journals/${cashierId}/balances?ownerType=CASHIER`);
    assert.equal(cRes.status, 200);
    assert.equal(cRes.body.balances.PENDING_COLLECTION, 500);
    assert.equal(cRes.body.balances.DUE_TO_MERCHANT, -500); // Credit
  });

  await t.test("POST /api/v1/ledger/postings records SETTLED event", async () => {
    const res = await request(server, "POST", "/api/v1/ledger/postings", {
      merchantId,
      cashierId,
      paymentId,
      amount,
      event: "SETTLED",
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.balanced, true);
  });

  await t.test("GET balances after settlement net to zero for cashier", async () => {
    const mRes = await request(server, "GET", `/api/v1/ledger/journals/${merchantId}/balances?ownerType=MERCHANT`);
    assert.equal(mRes.status, 200);
    assert.equal(mRes.body.balances.BANK, 500);
    assert.equal(mRes.body.balances.RECEIVABLE, 0); // Cleared
    assert.equal(mRes.body.balances.SALES, -500);

    const cRes = await request(server, "GET", `/api/v1/ledger/journals/${cashierId}/balances?ownerType=CASHIER`);
    assert.equal(cRes.status, 200);
    assert.equal(cRes.body.balances.PENDING_COLLECTION, 0); // Net 0
    assert.equal(cRes.body.balances.DUE_TO_MERCHANT, 0); // Net 0
  });

  await t.test("POST /api/v1/ledger/reconciliation matches EthSwitch report", async () => {
    const res = await request(server, "POST", "/api/v1/ledger/reconciliation", {
      merchantId,
      settlement: [{ paymentId, amount }],
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.reconciled, true);
    assert.equal(res.body.discrepancies.length, 0);
  });

  await t.test("POST /api/v1/ledger/close confirms cashier books are balanced", async () => {
    const res = await request(server, "POST", "/api/v1/ledger/close", {
      cashierId,
      items: [{ paymentId, amount, status: "SETTLED" }],
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.balanced, true);
    assert.equal(res.body.canClose, true);
  });

  await new Promise<void>((resolve) => server.close(() => resolve()));
  await repo.close();
});
