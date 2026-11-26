import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { AddressInfo } from "node:net";
import { createUserApp, IPullGatewayClient } from "./main";

test("Dual-Route Pull Funds: NPG card pull (sync), IPS pull (async), auth gate, and idempotencyKey dedup", async () => {
  let walletBalance = 0;
  let seq = 0;
  const stub: IPullGatewayClient = {
    async tokenizeNPG() { return "npg-token-xyz"; },
    async pullFundsNPG(_tok, amount) { return { pullRef: `npg-ref-${++seq}`, status: "OK", amount }; },
    async initiateIPSConnect(_u, bankCode) {
      const sessionId = `sess-${++seq}`;
      return { sessionId, redirectUrl: `https://ips.ethswitch.et/auth?bank=${bankCode}&s=${sessionId}` };
    },
    async pullFundsIPS() { return { pullRef: `ips-ref-${++seq}`, status: "PENDING" }; },
    async creditPayerLedger(_u, _r, amount) {
      walletBalance = Math.round((walletBalance + amount) * 100) / 100;
      return { newBalance: walletBalance };
    },
  };

  const app = createUserApp(stub);
  const srv = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;

  try {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const k1 = `k1-${suffix}`;
    const k2 = `k2-${suffix}`;
    const k3 = `k3-${suffix}`;

    const regResp = await fetch(`${baseUrl}/api/v1/users/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nationalId: `ET-99${suffix}`, phone: `+251911${Math.floor(100000 + Math.random() * 900000)}` }),
    });
    const { userId, accessToken } = (await regResp.json()) as { userId: string; accessToken: string };
    await fetch(`${baseUrl}/api/v1/users/${userId}/kyc/verify`, { method: "POST" });

    // 1. Auth gate check (401)
    const noAuth = await fetch(`${baseUrl}/api/v1/users/${userId}/pull-funds`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ route: "NPG", pan: "4111111111111234", cvv: "123", expiry: "12/28", amount: 300, idempotencyKey: k1 }),
    });
    assert.equal(noAuth.status, 401);

    // 2. NPG card pull (synchronous credit)
    const npgResp = await fetch(`${baseUrl}/api/v1/users/${userId}/pull-funds`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${accessToken}` },
      body: JSON.stringify({ route: "NPG", pan: "4111111111111234", cvv: "123", expiry: "12/28", amount: 300, idempotencyKey: k1 }),
    });
    assert.equal(npgResp.status, 200);
    const npgBody = (await npgResp.json()) as { status: string; newBalance: number; pullRef: string };
    assert.equal(npgBody.status, "CREDITED");
    assert.equal(npgBody.newBalance, 300);

    // 3. Duplicate idempotencyKey rejected (409)
    const dupResp = await fetch(`${baseUrl}/api/v1/users/${userId}/pull-funds`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${accessToken}` },
      body: JSON.stringify({ route: "NPG", pan: "4111111111111234", cvv: "123", expiry: "12/28", amount: 300, idempotencyKey: k1 }),
    });
    assert.equal(dupResp.status, 409);

    // 4. IPS pull before authorization rejected (403)
    const connResp = await fetch(`${baseUrl}/api/v1/users/${userId}/connect-account`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${accessToken}` },
      body: JSON.stringify({ bankCode: "CBE", accountNumber: "100055556666" }),
    });
    const { linkedAccountId, sessionId } = (await connResp.json()) as { linkedAccountId: string; sessionId: string };

    const ipsUnauth = await fetch(`${baseUrl}/api/v1/users/${userId}/pull-funds`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${accessToken}` },
      body: JSON.stringify({ route: "IPS", linkedAccountId, amount: 500, idempotencyKey: k2 }),
    });
    assert.equal(ipsUnauth.status, 403);

    // 5. Authorize IPS account then pull (202 PENDING)
    const callbackPayload = { sessionId, status: "AUTHORIZED", connectionToken: "ips-conn-secret" };
    const sig = createHmac("sha256", process.env.ETHSWITCH_WEBHOOK_SECRET ?? "dev-ethswitch-webhook-secret")
      .update(JSON.stringify(callbackPayload))
      .digest("hex");

    await fetch(`${baseUrl}/api/v1/connect/callback`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-ethswitch-signature": sig,
      },
      body: JSON.stringify(callbackPayload),
    });

    const ipsOk = await fetch(`${baseUrl}/api/v1/users/${userId}/pull-funds`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${accessToken}` },
      body: JSON.stringify({ route: "IPS", linkedAccountId, amount: 500, idempotencyKey: k3 }),
    });
    assert.equal(ipsOk.status, 202);
    const ipsBody = (await ipsOk.json()) as { status: string; pullRef: string };
    assert.equal(ipsBody.status, "PENDING");
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
});
