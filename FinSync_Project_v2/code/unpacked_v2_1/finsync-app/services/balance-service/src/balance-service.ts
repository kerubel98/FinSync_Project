import { randomUUID } from "crypto";
import { Allocation, BalanceAccount, BalanceReserve } from "./balance-account";
import { BalanceSplit, IBalanceRail } from "./ibalance-rail";

const c = (n: number) => Math.round(n * 100);
export type TopUpStatus = "REQUESTED" | "LOCKED" | "FAILED";

/** TopUp (SRP): a request to lock an amount at the customer's bank. */
export class TopUp {
  readonly topUpId = randomUUID();
  status: TopUpStatus = "REQUESTED";
  lockId?: string; failureReason?: string;
  constructor(readonly userId: string, readonly bankAccountId: string, readonly amount: number) {}
}
export interface PayResult { ok: boolean; reason?: string; partial?: boolean }
export interface Mismatch { lockId: string; recorded: number; atBank: number }

/** Splits are spread over the allocations in order, so one payment can draw from several bank locks. */
export function distribute(allocs: Allocation[], splits: BalanceSplit[]): Map<string, BalanceSplit[]> {
  const out = new Map<string, BalanceSplit[]>();
  const a = allocs.map((x) => ({ lockId: x.lockId, left: c(x.amount) }));
  let i = 0;
  for (const s of splits) {
    let need = c(s.amount);
    while (need > 0) {
      if (i >= a.length) throw new Error("Allocations do not cover the splits");
      const take = Math.min(need, a[i].left);
      if (take > 0) { const arr = out.get(a[i].lockId) ?? []; arr.push({ ...s, amount: take / 100 }); out.set(a[i].lockId, arr); a[i].left -= take; need -= take; }
      if (a[i].left === 0) i++;
    }
  }
  return out;
}

/** BalanceService: top up, pay, pay out reserves, release, and check the balance against the bank. */
export class BalanceService {
  private accounts = new Map<string, BalanceAccount>();
  /** PLACEHOLDER: how long a top-up lock lasts at the bank is an open question. */
  constructor(private readonly rail: IBalanceRail, private readonly lockTtlDays = 365) {}

  account(userId: string): BalanceAccount {
    let a = this.accounts.get(userId); if (!a) { a = new BalanceAccount(userId); this.accounts.set(userId, a); } return a;
  }

  async topUp(userId: string, bankAccountId: string, bankRef: string, amount: number, now: Date = new Date()): Promise<TopUp> {
    const t = new TopUp(userId, bankAccountId, amount);
    const r = await this.rail.lockFunds(bankRef, amount, new Date(now.getTime() + this.lockTtlDays * 86400000), t.topUpId);
    if (r.status !== "LOCKED") { t.status = "FAILED"; t.failureReason = r.reason; return t; }
    t.status = "LOCKED"; t.lockId = r.lockId; this.account(userId).addLock(r.lockId, bankAccountId, amount);
    return t;
  }

  private async run(acct: BalanceAccount, allocs: Allocation[], splits: BalanceSplit[]): Promise<PayResult> {
    const per = distribute(allocs, splits); let any = false;
    for (const [lockId, sp] of per) {
      const r = await this.rail.settleFromLock(lockId, sp);
      if (!r.ok) { if (any) acct.needsAttention = true; return { ok: false, reason: r.reason, partial: any }; }
      acct.commit([{ lockId, amount: sp.reduce((s, x) => s + c(x.amount), 0) / 100 }]); any = true;
    }
    return { ok: true };
  }
  private total(splits: BalanceSplit[]): number { return splits.reduce((s, x) => s + c(x.amount), 0) / 100; }

  /** Pay from the available balance (not from reserves). */
  async payFromBalance(userId: string, splits: BalanceSplit[]): Promise<PayResult> {
    const acct = this.account(userId);
    if (acct.needsAttention) return { ok: false, reason: "Account needs checking" };
    const amount = this.total(splits);
    if (amount <= 0) return { ok: false, reason: "Nothing to pay" };
    if (c(amount) > c(acct.available)) return { ok: false, reason: "Not enough available balance" };
    return this.run(acct, acct.plan(amount), splits);
  }
  reserveForOrder(userId: string, orderId: string, amount: number): BalanceReserve { return this.account(userId).reserve(orderId, amount); }
  releaseReserve(userId: string, reserveId: string): void { this.account(userId).releaseReserve(reserveId); }

  /** Pay a reserve out to the parties on the order. The splits must add up to the reserve. */
  async payReserve(userId: string, reserveId: string, splits: BalanceSplit[]): Promise<PayResult> {
    const acct = this.account(userId); const r = acct.getReserve(reserveId);
    if (r.status !== "HELD") return { ok: false, reason: `Reserve is ${r.status}` };
    if (c(this.total(splits)) !== c(r.amount)) return { ok: false, reason: "Splits must add up to the reserve" };
    const res = await this.run(acct, acct.plan(r.amount), splits);
    if (res.ok) acct.markReservePaid(reserveId);
    return res;
  }

  /** Give back whole locks the customer does not need. Returns the amount released. */
  async releaseUnused(userId: string): Promise<number> {
    const acct = this.account(userId); let back = 0;
    for (const l of acct.releasableLocks()) { back += await this.rail.releaseRemainder(l.lockId); acct.markLockReleased(l.lockId); }
    return back;
  }

  /** Daily match: what we recorded against what the bank says is left in each lock. */
  async reconcile(userId: string): Promise<Mismatch[]> {
    const out: Mismatch[] = [];
    for (const l of this.account(userId).lockSnapshot()) {
      const atBank = await this.rail.lockRemaining(l.lockId);
      if (c(atBank) !== c(l.remaining)) out.push({ lockId: l.lockId, recorded: l.remaining, atBank });
    }
    return out;
  }
}
