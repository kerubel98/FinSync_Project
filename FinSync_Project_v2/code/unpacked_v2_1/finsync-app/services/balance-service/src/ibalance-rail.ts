export interface BalanceSplit { recipientAccountId: string; amount: number; purpose: string }
export interface LockOutcome { lockId: string; status: "LOCKED" | "FAILED"; reason?: string }
/** The part of the payment rail the balance service needs. A local copy so services never import each other. */
export interface IBalanceRail {
  lockFunds(fromAccountRef: string, amount: number, expiresAt: Date, reference: string): Promise<LockOutcome>;
  settleFromLock(lockId: string, splits: BalanceSplit[]): Promise<{ ok: boolean; reason?: string }>;
  releaseRemainder(lockId: string): Promise<number>;
  lockRemaining(lockId: string): Promise<number>;
}
