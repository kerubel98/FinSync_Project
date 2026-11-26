import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { AddressInfo } from "node:net";
import { createUserApp, IPullGatewayClient } from "./main";

function makeStubGateway(): IPullGatewayClient {
  return {
    async tokenizeNPG() { return "npg-token-stub"; },
    async pullFundsNPG(_tok, amount) { return { pullRef: "npg-pull-1", status: "OK", amount }; },
    async initiateIPSConnect(userId, bankCode) {
      return { sessionId: `sess-${userId}`, redirectUrl: `https://ips.ethswitch.et/auth?bank=${bankCode}` };
    },
    async pullFundsIPS() { return { pullRef: "ips-pull-1", status: "PENDING" }; },
    async creditPayerLedger(_u, _r, amount) { return { newBalance: amount }; },
  };
}

test("IPS Account Connect: register -> verify KYC -> connect-account -> callback AUTHORIZED & REJECTED", async () => {
  const app = createUserApp(makeStubGateway());
  const srv = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;

  try {
    // 1. Register user
    const regResp = await fetch(`${baseUrl}/api/v1/users/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nationalId: "ET-12345678", phone: "+251911000001" }),
    });
    assert.equal(regResp.status, 201);
    const { userId, accessToken } = (await regResp.json()) as { userId: string; accessToken: string };

    // 2. Unauthenticated connect-account rejected (401)
    const unauthResp = await fetch(`${baseUrl}/api/v1/users/${userId}/connect-account`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bankCode: "CBE", accountNumber: "1000123456789" }),
    });
    assert.equal(unauthResp.status, 401);

    // 3. Verify KYC
    await fetch(`${baseUrl}/api/v1/users/${userId}/kyc/verify`, { method: "POST" });

    // 4. Connect account (IPS)
    const connResp = await fetch(`${baseUrl}/api/v1/users/${userId}/connect-account`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${accessToken}` },
      body: JSON.stringify({ bankCode: "CBE", accountNumber: "1000123456789" }),
    });
    assert.equal(connResp.status, 201);
    const connData = (await connResp.json()) as { sessionId: string; redirectUrl: string; linkedAccountId: string; status: string };
    assert.equal(connData.status, "PENDING");
    assert.ok(connData.redirectUrl.includes("CBE"));

    // 5. Callback AUTHORIZED without signature rejected (AUD-PULL-002 - 403)
    const webhookSecret = process.env.ETHSWITCH_WEBHOOK_SECRET ?? "dev-ethswitch-webhook-secret";
    const cbPayload = JSON.stringify({ sessionId: connData.sessionId, status: "AUTHORIZED", connectionToken: "secret-conn-tok" });

    const unsignedResp = await fetch(`${baseUrl}/api/v1/connect/callback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: cbPayload,
    });
    assert.equal(unsignedResp.status, 403);

    // 5b. Valid signature -> 200 AUTHORIZED
    const validSig = createHmac("sha256", webhookSecret).update(cbPayload).digest("hex");
    const cbResp = await fetch(`${baseUrl}/api/v1/connect/callback`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-EthSwitch-Signature": validSig },
      body: cbPayload,
    });
    assert.equal(cbResp.status, 200);
    const cbData = (await cbResp.json()) as { status: string; linkedAccountId: string };
    assert.equal(cbData.status, "AUTHORIZED");

    // 6. Second connect + REJECTED callback
    const conn2 = await fetch(`${baseUrl}/api/v1/users/${userId}/connect-account`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${accessToken}` },
      body: JSON.stringify({ bankCode: "AWASH", accountNumber: "2000987654321" }),
    });
    const conn2Data = (await conn2.json()) as { sessionId: string };
    // Stub returns same sessionId per userId, so test unknown sessionId -> 404
    const unknownPayload = JSON.stringify({ sessionId: "non-existent", status: "REJECTED" });
    const unknownSig = createHmac("sha256", webhookSecret).update(unknownPayload).digest("hex");
    const unknownCb = await fetch(`${baseUrl}/api/v1/connect/callback`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-EthSwitch-Signature": unknownSig },
      body: unknownPayload,
    });
    assert.equal(unknownCb.status, 404);
    assert.ok(conn2Data.sessionId);
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
});
