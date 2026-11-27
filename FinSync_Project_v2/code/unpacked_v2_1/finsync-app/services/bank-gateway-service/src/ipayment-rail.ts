export interface Split { recipientAccountId: string; amount: number; purpose: string }
export interface RailResult { ok: boolean; reason?: string; railRef?: string }
export interface LockResult { lockId: string; status: "LOCKED" | "FAILED"; reason?: string }

/**
 * IPaymentRail (DIP): everything in FinSync depends on this interface, never on a bank or the switch directly.
 * ASSUMED capabilities of the EthSwitch interface, to be proven in Phase 0:
 *   lockFunds          lock an amount at the customer's bank (a top-up)
 *   settleFromLock     pay several recipients out of that lock, and do it many times until the lock is used up
 *   releaseRemainder   give back whatever is left in the lock
 *   lockRemaining      read what is left (used by the daily balance match)
 */
export interface IPaymentRail {
  requestAccountApproval(userId: string, bankCode: string, bankReference: string): Promise<"PENDING" | "APPROVED" | "REJECTED">;
  pay(fromAccountRef: string, toAccountId: string, amount: number, reference: string): Promise<RailResult>;
  lockFunds(fromAccountRef: string, amount: number, expiresAt: Date, reference: string): Promise<LockResult>;
  settleFromLock(lockId: string, splits: Split[]): Promise<RailResult>;
  releaseRemainder(lockId: string): Promise<number>;
  lockRemaining(lockId: string): Promise<number>;
}
