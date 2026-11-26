import test from "node:test";
import assert from "node:assert/strict";
import { server, gateway } from "./main";

test("bank-gateway-service HTTP API - Health & Verify Account", async () => {
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 3002;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // Health check
    const healthResp = await fetch(`${baseUrl}/health`);
    assert.equal(healthResp.status, 200);
    const healthData = await healthResp.json() as any;
    assert.equal(healthData.status, "UP");

    // Verify account
    const verifyResp = await fetch(`${baseUrl}/api/v1/bank/verify-account`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: "u-http-1", bankCode: "CBE", bankReference: "cbe-123" }),
    });
    assert.equal(verifyResp.status, 200);
    const verifyData = await verifyResp.json() as any;
    assert.equal(verifyData.status, "APPROVED");

    // Push payment via HTTP
    gateway.fundAccount("acc-from", 1000);
    const payResp = await fetch(`${baseUrl}/api/v1/bank/pay`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ from: "acc-from", to: "acc-to", amount: 250, reference: "http-tx-1" }),
    });
    assert.equal(payResp.status, 200);
    const payData = await payResp.json() as any;
    assert.equal(payData.ok, true);
    assert.equal(gateway.balanceOf("acc-to"), 250);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
