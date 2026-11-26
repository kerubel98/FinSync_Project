import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { AddressInfo } from "node:net";
import { asymmetricQR, paymentStore, server, setWalletClient } from "./main";
import { PaymentRequest } from "./payment-request";

function makeBearerToken(sub: string, secret = process.env.JWT_SECRET ?? "dev-only-secret-do-not-use-in-prod"): string {
  const h = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const p = Buffer.from(JSON.stringify({ sub, exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url");
  const s = createHmac("sha256", secret).update(`${h}.${p}`).digest("base64url");
  return `${h}.${p}.${s}`;
}

test("Wallet Payment: Auth check (401), Guard 1 (overdraft rejected), Guard 2 (nonce replay rejected), compensation, and happy-path", async () => {
  let balance = 100;
  let compensated = 0;
  setWalletClient({
    async getPayerBalance() { return balance; },
    async paymentPush(_from, _to, _amt, ref) {
      if (ref === "fail-rail") return { ok: false, reason: "Switch network timeout" };
      return { ok: true, railRef: `es-push-${ref}` };
    },
    async debitPayerWallet(_u, _p, amt) {
      balance = Math.round((balance - amt) * 100) / 100;
      return { newBalance: balance };
    },
    async creditPayerWallet(_u, _ref, amt) {
      balance = Math.round((balance + amt) * 100) / 100;
      compensated += amt;
      return { newBalance: balance };
    },
  });

  await new Promise<void>((resolve) => server.listen(0, resolve));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const payerToken = makeBearerToken("payer-1");

  try {
    const merchantId = "merch-wallet-1";
    const acctId = "acct-wallet-1";
    const pr = PaymentRequest.create({
      merchantId,
      destinationAccountId: acctId,
      registeredAccountIds: new Set([acctId]),
      createdBy: { role: "MERCHANT", id: merchantId },
      mode: "ITEM_QR",
      items: [{ itemId: "item-1", qty: 1 }],
      prices: { lookup: () => ({ name: "Coffee", price: 250 }) },
    });
    pr.submitForApproval();
    const issued1 = asymmetricQR.issuePaymentToken(pr.paymentId, merchantId, 120);
    pr.approve("MERCHANT", issued1);
    const qrToken = issued1.token;
    paymentStore.set(pr.paymentId, pr);

    // 0. AUD-PULL-003: Missing or mismatched Bearer token rejected (401)
    const unauthResp = await fetch(`${baseUrl}/api/v1/payments/${pr.paymentId}/pay`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        payerId: "payer-1",
        bankAccountId: "wallet-payer-1",
        token: qrToken,
        source: "WALLET",
        paymentRef: "nonce-0",
      }),
    });
    assert.equal(unauthResp.status, 401);

    const wrongUserToken = makeBearerToken("other-user");
    const wrongUserResp = await fetch(`${baseUrl}/api/v1/payments/${pr.paymentId}/pay`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${wrongUserToken}` },
      body: JSON.stringify({
        payerId: "payer-1",
        bankAccountId: "wallet-payer-1",
        token: qrToken,
        source: "WALLET",
        paymentRef: "nonce-0",
      }),
    });
    assert.equal(wrongUserResp.status, 401);

    // 1. Guard 1: balance (100) < total (250) -> 400 Insufficient PAYER_BALANCE
    const guard1Resp = await fetch(`${baseUrl}/api/v1/payments/${pr.paymentId}/pay`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${payerToken}` },
      body: JSON.stringify({
        payerId: "payer-1",
        bankAccountId: "wallet-payer-1",
        token: qrToken,
        source: "WALLET",
        paymentRef: "nonce-1",
      }),
    });
    assert.equal(guard1Resp.status, 400);
    const g1Data = (await guard1Resp.json()) as { error: string };
    assert.match(g1Data.error, /Insufficient PAYER_BALANCE/);

    // 2. Top-up balance to 500 and issue fresh QR token
    balance = 500;
    const qrToken2 = asymmetricQR.issuePaymentToken(pr.paymentId, merchantId, 120).token;

    const okResp = await fetch(`${baseUrl}/api/v1/payments/${pr.paymentId}/pay`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${payerToken}` },
      body: JSON.stringify({
        payerId: "payer-1",
        bankAccountId: "wallet-payer-1",
        token: qrToken2,
        source: "WALLET",
        paymentRef: "nonce-2",
      }),
    });
    assert.equal(okResp.status, 200);
    const okData = (await okResp.json()) as { status: string; railRef: string; newBalance: number };
    assert.equal(okData.status, "PAID");
    assert.equal(okData.railRef, "es-push-nonce-2");
    assert.equal(okData.newBalance, 250);

    // 3. Guard 2: Create a second payment and try reusing paymentRef "nonce-2" -> 409 Conflict
    const pr2 = PaymentRequest.create({
      merchantId,
      destinationAccountId: acctId,
      registeredAccountIds: new Set([acctId]),
      createdBy: { role: "MERCHANT", id: merchantId },
      mode: "ITEM_QR",
      items: [{ itemId: "item-1", qty: 1 }],
      prices: { lookup: () => ({ name: "Coffee", price: 50 }) },
    });
    pr2.submitForApproval();
    const issued3 = asymmetricQR.issuePaymentToken(pr2.paymentId, merchantId, 120);
    pr2.approve("MERCHANT", issued3);
    const qrToken3 = issued3.token;
    paymentStore.set(pr2.paymentId, pr2);

    const guard2Resp = await fetch(`${baseUrl}/api/v1/payments/${pr2.paymentId}/pay`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${payerToken}` },
      body: JSON.stringify({
        payerId: "payer-1",
        bankAccountId: "wallet-payer-1",
        token: qrToken3,
        source: "WALLET",
        paymentRef: "nonce-2",
      }),
    });
    assert.equal(guard2Resp.status, 409);

    // 4. Compensation on rail failure
    const pr3 = PaymentRequest.create({
      merchantId,
      destinationAccountId: acctId,
      registeredAccountIds: new Set([acctId]),
      createdBy: { role: "MERCHANT", id: merchantId },
      mode: "ITEM_QR",
      items: [{ itemId: "item-1", qty: 1 }],
      prices: { lookup: () => ({ name: "Coffee", price: 50 }) },
    });
    pr3.submitForApproval();
    const issued4 = asymmetricQR.issuePaymentToken(pr3.paymentId, merchantId, 120);
    pr3.approve("MERCHANT", issued4);
    paymentStore.set(pr3.paymentId, pr3);

    const failResp = await fetch(`${baseUrl}/api/v1/payments/${pr3.paymentId}/pay`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${payerToken}` },
      body: JSON.stringify({
        payerId: "payer-1",
        bankAccountId: "wallet-payer-1",
        token: issued4.token,
        source: "WALLET",
        paymentRef: "fail-rail",
      }),
    });
    assert.equal(failResp.status, 400);
    assert.equal(compensated, 50);
    assert.equal(balance, 250); // balance restored
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
