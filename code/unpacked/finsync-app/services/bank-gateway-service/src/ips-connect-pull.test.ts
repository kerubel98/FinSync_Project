import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { AddressInfo } from "node:net";
import { server, setLedgerForwarder } from "./main";
import { EthSwitchGateway } from "./ethswitch-gateway";

test("IPS Connect, IPS Pull, Webhook HMAC verification, PaymentPush nonce guard, and Settlement Webhook", async () => {
  let forwardedCredits: { userId: string; pullRef: string; amount: number; route: string }[] = [];
  let forwardedSettlements: { merchantId: string; amount: number; railRef: string; settlementDate: string }[] = [];
  setLedgerForwarder({
    async creditPayer(userId, pullRef, amount, route) {
      forwardedCredits.push({ userId, pullRef, amount, route });
    },
    async notifySettlement(merchantId, amount, railRef, settlementDate) {
      forwardedSettlements.push({ merchantId, amount, railRef, settlementDate });
    },
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const secret = process.env.ETHSWITCH_WEBHOOK_SECRET ?? "dev-ethswitch-webhook-secret";

  try {
    // 1. IPS Connect
    const connResp = await fetch(`${baseUrl}/api/v1/ips/connect`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: "u-1", bankCode: "CBE", kycPackJWT: "jwt-kyc" }),
    });
    assert.equal(connResp.status, 200);
    const connData = (await connResp.json()) as { sessionId: string; redirectUrl: string };
    assert.ok(connData.sessionId.startsWith("es-ips-sess-"));
    assert.ok(connData.redirectUrl.includes(connData.sessionId));

    // 2. IPS Pull (async PENDING)
    const pullResp = await fetch(`${baseUrl}/api/v1/ips/pull`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ connectionToken: "conn-tok-1", amount: 750, idempotencyKey: "idem-ips-1" }),
    });
    assert.equal(pullResp.status, 202);
    const pullData = (await pullResp.json()) as { pullRef: string; status: string };
    assert.equal(pullData.status, "PENDING");

    // 3. IPS Webhook: reject invalid signature (403)
    const webhookPayload = JSON.stringify({ pullRef: pullData.pullRef, status: "SUCCESS", amount: 750, userId: "u-1" });
    const badWebhook = await fetch(`${baseUrl}/api/v1/ips/webhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-EthSwitch-Signature": "deadbeef" },
      body: webhookPayload,
    });
    assert.equal(badWebhook.status, 403);

    // 4. IPS Webhook: valid HMAC-SHA256 accepted & idempotent on replay
    const validSig = createHmac("sha256", secret).update(webhookPayload).digest("hex");
    const goodWebhook = await fetch(`${baseUrl}/api/v1/ips/webhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-EthSwitch-Signature": validSig },
      body: webhookPayload,
    });
    assert.equal(goodWebhook.status, 200);
    const whData = (await goodWebhook.json()) as { ok: boolean; amount: number };
    assert.equal(whData.ok, true);
    assert.equal(whData.amount, 750);
    assert.equal(forwardedCredits.length, 1);
    assert.equal(forwardedCredits[0].userId, "u-1");
    assert.equal(forwardedCredits[0].amount, 750);

    const replayWebhook = await fetch(`${baseUrl}/api/v1/ips/webhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-EthSwitch-Signature": validSig },
      body: webhookPayload,
    });
    const replayData = (await replayWebhook.json()) as { idempotent?: boolean };
    assert.equal(replayData.idempotent, true);

    // 5. Payment Push + Guard 2 (duplicate paymentRef nonce rejected)
    const push1 = await fetch(`${baseUrl}/api/v1/bank/payment-push`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        payerWalletRef: "wallet-u-1",
        merchantSettlementAccountId: "merch-acct-1",
        amount: 200,
        paymentRef: "pay-ref-1",
      }),
    });
    assert.equal(push1.status, 200);

    const pushDup = await fetch(`${baseUrl}/api/v1/bank/payment-push`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        payerWalletRef: "wallet-u-1",
        merchantSettlementAccountId: "merch-acct-1",
        amount: 200,
        paymentRef: "pay-ref-1",
      }),
    });
    assert.equal(pushDup.status, 400);

    // 6. T+1 Settlement Webhook
    const settlePayload = JSON.stringify({
      merchantId: "merch-1",
      amount: 200,
      railRef: "es-settle-1",
      settlementDate: "2026-11-26",
    });
    const settleSig = createHmac("sha256", secret).update(settlePayload).digest("hex");
    const settleResp = await fetch(`${baseUrl}/api/v1/settlement/webhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-EthSwitch-Signature": settleSig },
      body: settlePayload,
    });
    assert.equal(settleResp.status, 200);
    assert.equal(EthSwitchGateway.verifyWebhookSignature(settlePayload, settleSig, secret), true);
    assert.equal(forwardedSettlements.length, 1);
    assert.equal(forwardedSettlements[0].merchantId, "merch-1");
    assert.equal(forwardedSettlements[0].amount, 200);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
