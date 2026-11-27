import test from "node:test";
import assert from "node:assert/strict";
import { BalanceService, distribute } from "./balance-service";
import { BalanceAccount } from "./balance-account";
import { IBalanceRail } from "./ibalance-rail";

class FakeRail implements IBalanceRail {
  bank = new Map<string, number>(); locks = new Map<string, number>(); paid = new Map<string, number>(); n = 0; failOnCall = 0; calls = 0;
  async lockFunds(ref: string, amount: number) {
    if ((this.bank.get(ref) ?? 0) < amount) return { lockId: "", status: "FAILED" as const, reason: "Insufficient funds" };
    this.bank.set(ref, this.bank.get(ref)! - amount); const id = `L${++this.n}`; this.locks.set(id, amount); return { lockId: id, status: "LOCKED" as const };
  }
  async settleFromLock(id: string, splits: { recipientAccountId: string; amount: number }[]) {
    this.calls++; if (this.failOnCall && this.calls === this.failOnCall) return { ok: false, reason: "bank error" };
    const t = splits.reduce((s, x) => s + x.amount, 0); if (t > this.locks.get(id)!) return { ok: false, reason: "too much" };
    this.locks.set(id, this.locks.get(id)! - t); for (const s of splits) this.paid.set(s.recipientAccountId, (this.paid.get(s.recipientAccountId) ?? 0) + s.amount); return { ok: true };
  }
  async releaseRemainder(id: string) { const r = this.locks.get(id) ?? 0; this.locks.set(id, 0); this.bank.set("acc", (this.bank.get("acc") ?? 0) + r); return r; }
  async lockRemaining(id: string) { return this.locks.get(id) ?? 0; }
}
const mk = () => { const r = new FakeRail(); r.bank.set("acc", 5000); return { r, s: new BalanceService(r) }; };
const to = (id: string, amount: number) => ({ recipientAccountId: id, amount, purpose: "x" });

test("a top-up locks the amount at the bank and becomes the balance; a failed top-up changes nothing", async () => {
  const { r, s } = mk();
  const t = await s.topUp("u1", "b1", "acc", 2000);
  assert.equal(t.status, "LOCKED"); assert.equal(s.account("u1").total, 2000); assert.equal(r.bank.get("acc"), 3000);
  const bad = await s.topUp("u1", "b1", "acc", 99999);
  assert.equal(bad.status, "FAILED"); assert.equal(s.account("u1").total, 2000);
});
test("reserves come out of the available balance and can never exceed it", async () => {
  const { s } = mk(); await s.topUp("u1", "b1", "acc", 1000);
  const res = s.reserveForOrder("u1", "o1", 360);
  assert.equal(s.account("u1").available, 640); assert.equal(s.account("u1").total, 1000);
  assert.throws(() => s.reserveForOrder("u1", "o2", 700), /Not enough/);
  s.releaseReserve("u1", res.reserveId); assert.equal(s.account("u1").available, 1000);
});
test("paying from balance settles part of the bank lock and keeps the books matching", async () => {
  const { s, r } = mk(); await s.topUp("u1", "b1", "acc", 1000);
  assert.equal((await s.payFromBalance("u1", [to("merchant", 350)])).ok, true);
  assert.equal(s.account("u1").total, 650); assert.equal(r.paid.get("merchant"), 350);
  assert.deepEqual(await s.reconcile("u1"), []);
  assert.equal((await s.payFromBalance("u1", [to("merchant", 700)])).ok, false);
});
test("a payment can draw from several locks, oldest first", async () => {
  const { s, r } = mk(); await s.topUp("u1", "b1", "acc", 300); await s.topUp("u1", "b1", "acc", 500);
  assert.equal((await s.payFromBalance("u1", [to("m", 400)])).ok, true);
  const snap = s.account("u1").lockSnapshot(); assert.equal(snap[0].remaining, 0); assert.equal(snap[1].remaining, 400);
  assert.equal(r.paid.get("m"), 400);
});
test("a reserve pays out to merchant, courier and fees only when the splits match it", async () => {
  const { s, r } = mk(); await s.topUp("u1", "b1", "acc", 1000);
  const res = s.reserveForOrder("u1", "o1", 360);
  assert.equal((await s.payReserve("u1", res.reserveId, [to("m", 300), to("c", 50)])).ok, false);
  assert.equal((await s.payReserve("u1", res.reserveId, [to("m", 300), to("c", 50), to("p", 10)])).ok, true);
  assert.equal(s.account("u1").total, 640); assert.equal(s.account("u1").reserved, 0); assert.equal(r.paid.get("c"), 50);
  assert.equal((await s.payReserve("u1", res.reserveId, [to("m", 360)])).ok, false);
});
test("release gives back whole locks, but never leaves a held reserve uncovered", async () => {
  const { s, r } = mk(); await s.topUp("u1", "b1", "acc", 400); await s.topUp("u1", "b1", "acc", 600);
  s.reserveForOrder("u1", "o1", 500);
  assert.equal(await s.releaseUnused("u1"), 400);
  assert.equal(s.account("u1").total, 600); assert.equal(s.account("u1").available, 100);
  assert.equal(await s.releaseUnused("u1"), 0);
  assert.ok(r.bank.get("acc")! >= 4400);
});
test("the daily match finds a balance that drifted from the bank", async () => {
  const { s, r } = mk(); const t = await s.topUp("u1", "b1", "acc", 1000);
  r.locks.set(t.lockId!, 900);
  const m = await s.reconcile("u1"); assert.equal(m.length, 1); assert.equal(m[0].recorded, 1000); assert.equal(m[0].atBank, 900);
});
test("a payout that fails half way flags the account and stops further spending", async () => {
  const { s, r } = mk(); await s.topUp("u1", "b1", "acc", 300); await s.topUp("u1", "b1", "acc", 500);
  r.failOnCall = 2;
  const res = await s.payFromBalance("u1", [to("m", 400)]);
  assert.equal(res.ok, false); assert.equal(res.partial, true);
  assert.equal(s.account("u1").needsAttention, true);
  assert.equal((await s.payFromBalance("u1", [to("m", 10)])).ok, false);
  assert.throws(() => s.reserveForOrder("u1", "o", 10));
});
test("distribute spreads splits across allocations and rejects shortfalls", () => {
  const m = distribute([{ lockId: "A", amount: 100 }, { lockId: "B", amount: 300 }], [to("x", 150), to("y", 50)]);
  assert.deepEqual(m.get("A")!.map((x) => x.amount), [100]); assert.deepEqual(m.get("B")!.map((x) => x.amount), [50, 50]);
  assert.throws(() => distribute([{ lockId: "A", amount: 10 }], [to("x", 20)]));
  assert.ok(new BalanceAccount("u").total === 0);
});
