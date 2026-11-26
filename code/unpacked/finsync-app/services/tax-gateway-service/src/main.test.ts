import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { AddressInfo } from "node:net";
import { server } from "./main";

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

  await new Promise<void>((resolve) => server.close(() => resolve()));
});
