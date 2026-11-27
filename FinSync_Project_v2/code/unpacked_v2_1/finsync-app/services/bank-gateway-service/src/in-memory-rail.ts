import { randomUUID } from "crypto";
import { IPaymentRail, LockResult, RailResult, Split } from "./ipayment-rail";

const c = (n: number) => Math.round(n * 100);

/** Dev/test rail: models bank balances and locks so the rest of the system can be built and tested before the real switch exists. */
export class InMemoryPaymentRail implements IPaymentRail {
  private balances = new Map<string, number>();
  private locks = new Map<string, { ref: string; remaining: number }>();

  fund(ref: string, amount: number): void { this.balances.set(ref, (this.balances.get(ref) ?? 0) + amount); }
  balanceOf(ref: string): number { return this.balances.get(ref) ?? 0; }

  async requestAccountApproval(): Promise<"PENDING" | "APPROVED" | "REJECTED"> { return "APPROVED"; }

  async pay(from: string, to: string, amount: number, reference: string): Promise<RailResult> {
    if (this.balanceOf(from) < amount) return { ok: false, reason: "Insufficient funds" };
    this.balances.set(from, this.balanceOf(from) - amount);
    this.fund(to, amount);
    return { ok: true, railRef: `pay-${reference}` };
  }
  async lockFunds(from: string, amount: number, _expiresAt: Date, _reference: string): Promise<LockResult> {
    if (amount <= 0 || this.balanceOf(from) < amount) return { lockId: "", status: "FAILED", reason: "Insufficient funds" };
    this.balances.set(from, this.balanceOf(from) - amount);
    const lockId = randomUUID();
    this.locks.set(lockId, { ref: from, remaining: amount });
    return { lockId, status: "LOCKED" };
  }
  async settleFromLock(lockId: string, splits: Split[]): Promise<RailResult> {
    const l = this.locks.get(lockId);
    if (!l) return { ok: false, reason: "Unknown lock" };
    const total = splits.reduce((s, x) => s + c(x.amount), 0);
    if (total <= 0) return { ok: false, reason: "Nothing to settle" };
    if (total > c(l.remaining)) return { ok: false, reason: "Splits exceed what is left in the lock" };
    l.remaining = (c(l.remaining) - total) / 100;
    for (const s of splits) this.fund(s.recipientAccountId, s.amount);
    return { ok: true };
  }
  async releaseRemainder(lockId: string): Promise<number> {
    const l = this.locks.get(lockId);
    if (!l) return 0;
    const back = l.remaining; l.remaining = 0;
    this.fund(l.ref, back);
    return back;
  }
  async lockRemaining(lockId: string): Promise<number> { return this.locks.get(lockId)?.remaining ?? 0; }
}
