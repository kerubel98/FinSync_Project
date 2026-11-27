import { randomUUID } from "crypto";

const c = (n: number) => Math.round(n * 100);
export interface BalanceLock { lockId: string; bankAccountId: string; remaining: number }
export interface Allocation { lockId: string; amount: number }
export type ReserveStatus = "HELD" | "RELEASED" | "PAID";

/** BalanceReserve (SRP): an amount set aside inside the balance for one delivery order. */
export class BalanceReserve {
  readonly reserveId = randomUUID();
  status: ReserveStatus = "HELD";
  constructor(readonly orderId: string, readonly amount: number) {}
}

/**
 * BalanceAccount (SRP): the customer's FinSync balance. It is NOT a copy of the bank balance.
 * It records the bank locks made by top-ups (what is left in each) and the reserves held for deliveries.
 *   total = what is left across all locks;  available = total - held reserves.  Neither can go negative.
 * Spending draws from the oldest lock first. Planning does not change anything; commit does.
 */
export class BalanceAccount {
  private locks: BalanceLock[] = [];
  private reserves = new Map<string, BalanceReserve>();
  /** Set when a payout partly failed at the bank. Spending stops until the account is checked. */
  needsAttention = false;
  constructor(readonly userId: string) {}

  get total(): number { return this.locks.reduce((s, l) => s + c(l.remaining), 0) / 100; }
  get reserved(): number { return [...this.reserves.values()].filter((r) => r.status === "HELD").reduce((s, r) => s + c(r.amount), 0) / 100; }
  get available(): number { return (c(this.total) - c(this.reserved)) / 100; }
  lockSnapshot(): readonly BalanceLock[] { return this.locks.map((l) => ({ ...l })); }

  addLock(lockId: string, bankAccountId: string, amount: number): void {
    if (c(amount) <= 0) throw new Error("A top-up must be positive");
    this.locks.push({ lockId, bankAccountId, remaining: amount });
  }
  private guard(): void { if (this.needsAttention) throw new Error("Account needs checking before it can be used"); }

  reserve(orderId: string, amount: number): BalanceReserve {
    this.guard();
    if (c(amount) <= 0) throw new Error("A reserve must be positive");
    if (c(amount) > c(this.available)) throw new Error("Not enough available balance");
    const r = new BalanceReserve(orderId, amount); this.reserves.set(r.reserveId, r); return r;
  }
  getReserve(id: string): BalanceReserve { const r = this.reserves.get(id); if (!r) throw new Error("Unknown reserve"); return r; }
  releaseReserve(id: string): void {
    const r = this.getReserve(id); if (r.status !== "HELD") throw new Error(`Reserve is ${r.status}`); r.status = "RELEASED";
  }
  markReservePaid(id: string): void {
    const r = this.getReserve(id); if (r.status !== "HELD") throw new Error(`Reserve is ${r.status}`); r.status = "PAID";
  }

  /** Oldest lock first. Does not change the account. */
  plan(amount: number): Allocation[] {
    let need = c(amount); const out: Allocation[] = [];
    for (const l of this.locks) {
      if (need <= 0) break;
      const take = Math.min(need, c(l.remaining));
      if (take > 0) { out.push({ lockId: l.lockId, amount: take / 100 }); need -= take; }
    }
    if (need > 0) throw new Error("Not enough locked balance");
    return out;
  }
  /** Reduce locks by what the bank has actually settled. */
  commit(allocs: Allocation[]): void {
    for (const a of allocs) {
      const l = this.locks.find((x) => x.lockId === a.lockId);
      if (!l || c(a.amount) > c(l.remaining)) throw new Error("Allocation does not fit the lock");
      l.remaining = (c(l.remaining) - c(a.amount)) / 100;
    }
  }
  /** Locks that can be given back whole without leaving held reserves uncovered. */
  releasableLocks(): BalanceLock[] {
    return this.locks.filter((l) => c(l.remaining) > 0 && c(this.total) - c(l.remaining) >= c(this.reserved)).map((l) => ({ ...l }));
  }
  markLockReleased(lockId: string): void { const l = this.locks.find((x) => x.lockId === lockId); if (l) l.remaining = 0; }
}
