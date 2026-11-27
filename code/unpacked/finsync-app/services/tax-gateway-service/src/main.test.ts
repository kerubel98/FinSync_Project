import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { AddressInfo } from "node:net";
import { createHmac } from "node:crypto";
import { server } from "./main";

function request(
  app: http.Server,
  method: string,
  path: string,
  body?: any,
  headers?: Record<string, string>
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
          ...(headers ?? {}),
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

test("tax-gateway-service HTTP API Endpoints", async (t) => {
  await new Promise<void>((resolve) => server.listen(0, resolve));

  await t.test("GET /health", async () => {
    const res = await request(server, "GET", "/health");
    assert.equal(res.status, 200);
    assert.equal(res.body.status, "UP");
    assert.equal(res.body.service, "tax-gateway-service");
  });

  await t.test("POST /api/v1/tax/tin/verify validates known Ethiopian business TIN", async () => {
    const res = await request(server, "POST", "/api/v1/tax/tin/verify", {
      tin: "TIN-ETH-CBE",
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.valid, true);
    assert.ok(res.body.legalName.includes("Commercial Bank of Ethiopia"));
  });

  await t.test("POST /api/v1/tax/tin/verify auto-validates developer sandbox TINs", async () => {
    const res = await request(server, "POST", "/api/v1/tax/tin/verify", {
      tin: "TIN-TEST-998877",
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.valid, true);
  });

  await t.test("POST /api/v1/tax/sales generates fiscal receipt with VAT calculation", async () => {
    const res = await request(server, "POST", "/api/v1/tax/sales", {
      merchantTin: "TIN-ETH-CBE",
      paymentId: `pay-${Date.now()}`,
      amount: 1000,
      itemCount: 2,
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.status, "RECORDED");
    assert.equal(res.body.vatAmount, 150); // 15% of 1000
    assert.ok(res.body.fiscalReceiptNumber.startsWith("MOR-"));
  });

  await t.test("POST /api/v1/tax/tin/webhook rejects invalid HMAC signature (401) and accepts valid MOR webhook (AUD-PLAT-007)", async () => {
    const badRes = await request(server, "POST", "/api/v1/tax/tin/webhook", {
      merchantId: "merch-w-1",
      tin: "WEBHOOK-TIN-777",
      decision: "APPROVED",
    }, { "x-mor-signature": "invalid-sig" });
    assert.equal(badRes.status, 401);

    const payload = "merch-w-1:WEBHOOK-TIN-777:APPROVED";
    const validSig = createHmac("sha256", "dev-mor-webhook-secret").update(payload).digest("hex");
    const okRes = await request(server, "POST", "/api/v1/tax/tin/webhook", {
      merchantId: "merch-w-1",
      tin: "WEBHOOK-TIN-777",
      legalName: "Abay Agro Processing PLC",
      decision: "APPROVED",
    }, { "x-mor-signature": validSig });
    assert.equal(okRes.status, 200);
    assert.equal(okRes.body.acknowledged, true);

    // Verify registered TIN now resolves with its legalName
    const verifyRes = await request(server, "POST", "/api/v1/tax/tin/verify", { tin: "WEBHOOK-TIN-777" });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.body.valid, true);
    assert.equal(verifyRes.body.legalName, "Abay Agro Processing PLC");
  });

  await t.test("POST /api/v1/tax/sales rejects tampered X-Service-Token (AUD-PLAT-001)", async () => {
    const badRes = await request(server, "POST", "/api/v1/tax/sales", {
      merchantTin: "TIN-ETH-CBE",
      paymentId: `pay-bad-${Date.now()}`,
      amount: 500,
    }, { "x-service-token": "tampered-token" });
    assert.equal(badRes.status, 401);
  });

  await new Promise<void>((resolve) => server.close(() => resolve()));
});
