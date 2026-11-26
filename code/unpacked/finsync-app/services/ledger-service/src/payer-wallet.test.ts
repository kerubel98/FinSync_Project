import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { AddressInfo } from "node:net";
import { server } from "./main";

function signEthSwitchJWT(payload: Record<string, unknown>, secret: string): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = createHmac("sha256", secret).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${sig}`;
}

test("Payer Wallet Ledger: authority-gated credit, pullRef dedup, balance query, debit overdraft guard, and T+1 settlement", async () => {
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const secret = process.env.ETHSWITCH_AUTHORITY_SECRET ?? "dev-ethswitch-authority-secret";
  const userId = randomUUID();
  const merchantId = randomUUID();
  const pullRef = `pull-${randomUUID()}`;
  const paymentId = `pay-${randomUUID()}`;
  const railRef = `settle-${randomUUID()}`;

  try {
    // 1. Reject invalid EthSwitch authority JWT (403)
    const badCredit = await fetch(`${baseUrl}/api/v1/ledger/payer-credit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, pullRef, amount: 1000, route: "NPG", ethswitchAuthorityJWT: "bad.jwt.token" }),
    });
    assert.equal(badCredit.status, 403);

    // 1b. Reject mismatched amount between body and EthSwitch authority JWT (AUD-PULL-004 - 403)
    const mismatchJWT = signEthSwitchJWT({ sub: userId, pullRef, amount: 10, iss: "ethswitch" }, secret);
    const mismatchCredit = await fetch(`${baseUrl}/api/v1/ledger/payer-credit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, pullRef, amount: 100000, route: "NPG", ethswitchAuthorityJWT: mismatchJWT }),
    });
    assert.equal(mismatchCredit.status, 403);
    const mismatchData = (await mismatchCredit.json()) as { error: string };
    assert.match(mismatchData.error, /amount/);

    // 2. Valid EthSwitch authority JWT credits PAYER_BALANCE
    const authJWT = signEthSwitchJWT({ sub: userId, pullRef, amount: 1000, iss: "ethswitch" }, secret);
    const okCredit = await fetch(`${baseUrl}/api/v1/ledger/payer-credit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, pullRef, amount: 1000, route: "NPG", ethswitchAuthorityJWT: authJWT }),
    });
    assert.equal(okCredit.status, 201);
    const creditData = (await okCredit.json()) as { newBalance: number; balanced: boolean };
    assert.equal(creditData.newBalance, 1000);
    assert.equal(creditData.balanced, true);

    // 3. Duplicate pullRef rejected (409)
    const dupCredit = await fetch(`${baseUrl}/api/v1/ledger/payer-credit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, pullRef, amount: 1000, route: "NPG", ethswitchAuthorityJWT: authJWT }),
    });
    assert.equal(dupCredit.status, 409);

    // 4. Query balance
    const balResp = await fetch(`${baseUrl}/api/v1/ledger/payer/${userId}/balance`);
    assert.equal(balResp.status, 200);
    const balData = (await balResp.json()) as { balance: number; currency: string };
    assert.equal(balData.balance, 1000);
    assert.equal(balData.currency, "ETB");

    // 5. Overdraft debit rejected (400)
    const overDebit = await fetch(`${baseUrl}/api/v1/ledger/payer-debit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, paymentId, amount: 1500 }),
    });
    assert.equal(overDebit.status, 400);

    // 6. Valid debit reduces balance
    const okDebit = await fetch(`${baseUrl}/api/v1/ledger/payer-debit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, paymentId, amount: 350.5 }),
    });
    assert.equal(okDebit.status, 201);
    const debitData = (await okDebit.json()) as { newBalance: number; balanced: boolean };
    assert.equal(debitData.newBalance, 649.5);
    assert.equal(debitData.balanced, true);

    // 7. T+1 settlement notification
    const settleJWT = signEthSwitchJWT({ sub: merchantId, iss: "ethswitch" }, secret);
    const settleResp = await fetch(`${baseUrl}/api/v1/ledger/settlement-notify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        merchantId,
        amount: 350.5,
        railRef,
        settlementDate: "2026-11-26",
        ethswitchAuthorityJWT: settleJWT,
      }),
    });
    assert.equal(settleResp.status, 201);
    const settleData = (await settleResp.json()) as { settled: boolean; balanced: boolean };
    assert.equal(settleData.settled, true);
    assert.equal(settleData.balanced, true);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
