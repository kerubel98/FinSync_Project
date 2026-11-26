import { randomUUID } from "crypto";
import { IPaymentRail, IPSConnectResult, IPSPullResult, LockResult, NPGPullResult, RailResult, Split } from "./ipayment-rail";

const c = (n: number) => Math.round(n * 100);
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Dev/test rail. Models balances and locks so the rest of the system can be built and tested before the real switch is available. */
export class InMemoryPaymentRail implements IPaymentRail {
  private balances = new Map<string, number>();
  private locks = new Map<string, { ref: string; amount: number; open: boolean }>();
  private usedNonces = new Set<string>();

  fund(ref: string, amount: number): void { this.balances.set(ref, round2((this.balances.get(ref) ?? 0) + amount)); }
  balanceOf(ref: string): number { return this.balances.get(ref) ?? 0; }

  async requestAccountApproval(): Promise<"PENDING" | "APPROVED" | "REJECTED"> { return "APPROVED"; }

  async pay(from: string, to: string, amount: number, reference: string): Promise<RailResult> {
    if (this.balanceOf(from) < amount) return { ok: false, reason: "Insufficient funds" };
    this.balances.set(from, round2(this.balanceOf(from) - amount));
    this.fund(to, amount);
    return { ok: true, railRef: `pay-${reference}` };
  }
  async lockFunds(from: string, amount: number, _expiresAt: Date, _reference: string): Promise<LockResult> {
    if (this.balanceOf(from) < amount) return { lockId: "", status: "FAILED", reason: "Insufficient funds" };
    this.balances.set(from, round2(this.balanceOf(from) - amount));
    const lockId = randomUUID();
    this.locks.set(lockId, { ref: from, amount, open: true });
    return { lockId, status: "LOCKED" };
  }
  async releaseLock(lockId: string): Promise<void> {
    const l = this.locks.get(lockId);
    if (!l || !l.open) return;
    l.open = false;
    this.fund(l.ref, l.amount);
  }
  async settleLock(lockId: string, splits: Split[]): Promise<RailResult> {
    const l = this.locks.get(lockId);
    if (!l || !l.open) return { ok: false, reason: "Lock not open" };
    if (splits.reduce((s, x) => s + c(x.amount), 0) !== c(l.amount)) return { ok: false, reason: "Splits must equal the locked amount" };
    l.open = false;
    for (const s of splits) this.fund(s.recipientAccountId, s.amount);
    return { ok: true };
  }

  async pullFundsNPG(npgCardToken: string, amount: number, idempotencyKey: string): Promise<NPGPullResult> {
    const rounded = round2(amount);
    if (!npgCardToken || rounded <= 0) {
      return { pullRef: "", status: "FAILED", amount: 0, reason: "Invalid token or amount" };
    }
    if (this.usedNonces.has(idempotencyKey)) {
      return { pullRef: "", status: "FAILED", amount: 0, reason: "Duplicate idempotencyKey" };
    }
    this.usedNonces.add(idempotencyKey);
    return { pullRef: `npg-pull-${randomUUID()}`, status: "OK", amount: rounded };
  }

  async initiateIPSConnect(_userId: string, _bankCode: string, _kycPackJWT: string): Promise<IPSConnectResult> {
    const sessionId = `ips-sess-${randomUUID()}`;
    return { sessionId, redirectUrl: `https://ips.ethswitch.et/auth?session=${sessionId}` };
  }

  async pullFundsIPS(connectionToken: string, amount: number, idempotencyKey: string): Promise<IPSPullResult> {
    if (!connectionToken || round2(amount) <= 0) {
      return { pullRef: "", status: "FAILED", reason: "Invalid connectionToken or amount" };
    }
    if (this.usedNonces.has(idempotencyKey)) {
      return { pullRef: "", status: "FAILED", reason: "Duplicate idempotencyKey" };
    }
    this.usedNonces.add(idempotencyKey);
    return { pullRef: `ips-pull-${randomUUID()}`, status: "PENDING" };
  }

  async paymentPush(_payerWalletRef: string, _merchantSettlementAccountId: string, amount: number, paymentRef: string): Promise<RailResult> {
    if (round2(amount) <= 0) return { ok: false, reason: "Amount must be positive" };
    if (this.usedNonces.has(paymentRef)) return { ok: false, reason: "Duplicate paymentRef nonce" };
    this.usedNonces.add(paymentRef);
    return { ok: true, railRef: `ethswitch-push-${paymentRef}` };
  }

  async notifySettlement(_merchantId: string, _amount: number, _railRef: string, _settlementDate: string): Promise<void> {
    // Recorded in sandbox
  }
}
