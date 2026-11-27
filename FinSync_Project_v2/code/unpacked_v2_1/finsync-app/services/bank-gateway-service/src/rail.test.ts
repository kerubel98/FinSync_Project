import test from "node:test";
import assert from "node:assert/strict";
import { InMemoryPaymentRail } from "./in-memory-rail";

const lock = async (r: InMemoryPaymentRail, amt: number) => { r.fund("payer", 2000); return (await r.lockFunds("payer", amt, new Date(), "t")).lockId; };

test("one lock can be settled many times, to several recipients, until it is used up", async () => {
  const r = new InMemoryPaymentRail(); const id = await lock(r, 1000);
  assert.equal(r.balanceOf("payer"), 1000);
  assert.equal((await r.settleFromLock(id, [{ recipientAccountId: "m1", amount: 350, purpose: "payment" }])).ok, true);
  assert.equal(await r.lockRemaining(id), 650);
  const res = await r.settleFromLock(id, [{ recipientAccountId: "m2", amount: 300, purpose: "item" }, { recipientAccountId: "courier", amount: 50, purpose: "delivery" }, { recipientAccountId: "platform", amount: 10, purpose: "fee" }]);
  assert.equal(res.ok, true); assert.equal(await r.lockRemaining(id), 290);
  assert.equal(r.balanceOf("m2"), 300); assert.equal(r.balanceOf("courier"), 50);
});
test("settling more than is left is rejected and changes nothing", async () => {
  const r = new InMemoryPaymentRail(); const id = await lock(r, 100);
  assert.equal((await r.settleFromLock(id, [{ recipientAccountId: "m", amount: 100.01, purpose: "x" }])).ok, false);
  assert.equal(await r.lockRemaining(id), 100); assert.equal(r.balanceOf("m"), 0);
});
test("release returns only the remainder to the customer", async () => {
  const r = new InMemoryPaymentRail(); const id = await lock(r, 500);
  await r.settleFromLock(id, [{ recipientAccountId: "m", amount: 120, purpose: "x" }]);
  assert.equal(await r.releaseRemainder(id), 380);
  assert.equal(r.balanceOf("payer"), 1500 + 380); assert.equal(await r.lockRemaining(id), 0);
});
test("a lock needs funds", async () => {
  const r = new InMemoryPaymentRail(); r.fund("payer", 50);
  assert.equal((await r.lockFunds("payer", 500, new Date(), "t")).status, "FAILED");
});
