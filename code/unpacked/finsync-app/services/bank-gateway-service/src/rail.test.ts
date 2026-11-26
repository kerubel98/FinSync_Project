import test from "node:test";
import assert from "node:assert/strict";
import { InMemoryPaymentRail } from "./in-memory-rail";

test("lock holds funds; settle splits to all recipients", async () => {
  const r = new InMemoryPaymentRail(); r.fund("payer", 1000);
  const lock = await r.lockFunds("payer", 500, new Date(), "o1");
  assert.equal(lock.status, "LOCKED"); assert.equal(r.balanceOf("payer"), 500);
  const res = await r.settleLock(lock.lockId, [
    { recipientAccountId: "merchant", amount: 400, purpose: "item" },
    { recipientAccountId: "courier", amount: 60, purpose: "delivery" },
    { recipientAccountId: "platform", amount: 40, purpose: "fee" }]);
  assert.equal(res.ok, true);
  assert.equal(r.balanceOf("merchant"), 400); assert.equal(r.balanceOf("courier"), 60);
});
test("splits that do not equal the lock are rejected", async () => {
  const r = new InMemoryPaymentRail(); r.fund("payer", 1000);
  const lock = await r.lockFunds("payer", 500, new Date(), "o1");
  assert.equal((await r.settleLock(lock.lockId, [{ recipientAccountId: "m", amount: 499, purpose: "x" }])).ok, false);
});
test("release returns funds; lock fails without funds", async () => {
  const r = new InMemoryPaymentRail(); r.fund("payer", 100);
  const lock = await r.lockFunds("payer", 100, new Date(), "o1");
  await r.releaseLock(lock.lockId); assert.equal(r.balanceOf("payer"), 100);
  assert.equal((await r.lockFunds("payer", 500, new Date(), "o2")).status, "FAILED");
});
