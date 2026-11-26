import { test } from "node:test";
import assert from "node:assert/strict";
import { NPGCardTokenizer } from "./npg-card-tokenizer";
import { EthSwitchGateway } from "./ethswitch-gateway";

test("NPGCardTokenizer: tokenizes valid PAN/CVV/expiry without returning raw card data", async () => {
  const tokenizer = new NPGCardTokenizer({ mode: "SIMULATED_SANDBOX" });
  const token = await tokenizer.tokenize("4111 1111 1111 1234", "123", "12/28");
  assert.ok(token.startsWith("npg-token-"));
  assert.ok(!token.includes("4111"));
  assert.ok(!token.includes("123"));
});

test("NPGCardTokenizer: rejects invalid PAN, CVV, expiry, and issuer-declined cards", async () => {
  const tokenizer = new NPGCardTokenizer({ mode: "SIMULATED_SANDBOX" });
  await assert.rejects(() => tokenizer.tokenize("123", "123", "12/28"), /Invalid card PAN/);
  await assert.rejects(() => tokenizer.tokenize("4111111111111234", "12", "12/28"), /Invalid CVV/);
  await assert.rejects(() => tokenizer.tokenize("4111111111111234", "123", "99/28"), /Invalid expiry/);
  await assert.rejects(() => tokenizer.tokenize("4111111111110000", "123", "12/28"), /Card rejected/);
});

test("EthSwitchGateway.pullFundsNPG: synchronous pull succeeds, funds settlement pool, and blocks duplicate idempotencyKey", async () => {
  const gw = new EthSwitchGateway({ mode: "SIMULATED_SANDBOX" });
  const res1 = await gw.pullFundsNPG("npg-token-valid-1", 500.25, "idem-npg-1");
  assert.equal(res1.status, "OK");
  assert.equal(res1.amount, 500.25);
  assert.ok(res1.pullRef.startsWith("es-npg-pull-"));
  assert.equal(gw.balanceOf("ETHSWITCH_SETTLEMENT_POOL"), 500.25);

  const dup = await gw.pullFundsNPG("npg-token-valid-1", 500.25, "idem-npg-1");
  assert.equal(dup.status, "FAILED");
  assert.match(dup.reason ?? "", /Duplicate idempotencyKey/);

  const declined = await gw.pullFundsNPG("npg-token-DECLINE", 100, "idem-npg-2");
  assert.equal(declined.status, "FAILED");
});
