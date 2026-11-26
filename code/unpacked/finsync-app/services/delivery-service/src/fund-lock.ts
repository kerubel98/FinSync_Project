export type LockStatus = "LOCKED" | "RELEASED" | "SETTLED" | "FAILED";

/** FundLock (SRP): a hold at the payer's bank. Mirrors what IPaymentRail returned; the bank is the source of truth. */
export class FundLock {
  status: LockStatus;
  constructor(readonly lockId: string, readonly payerId: string, readonly accountRef: string, readonly amount: number, readonly expiresAt: Date, status: LockStatus = "LOCKED") {
    this.status = status;
  }
}
