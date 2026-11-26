export interface Split { recipientAccountId: string; amount: number; purpose: string }
export interface RailResult { ok: boolean; reason?: string; railRef?: string }
export interface LockResult { lockId: string; status: "LOCKED" | "FAILED"; reason?: string }

export interface NPGPullResult {
  pullRef: string;
  status: "OK" | "FAILED";
  amount: number;
  reason?: string;
}

export interface IPSConnectResult {
  sessionId: string;
  redirectUrl: string;
}

export interface IPSPullResult {
  pullRef: string;
  status: "PENDING" | "FAILED";
  reason?: string;
}

/**
 * IPaymentRail (DIP): everything in FinSync depends on this interface, never on a bank or on the switch directly.
 */
export interface IPaymentRail {
  requestAccountApproval(userId: string, bankCode: string, bankReference: string): Promise<"PENDING" | "APPROVED" | "REJECTED">;
  pay(fromAccountRef: string, toAccountId: string, amount: number, reference: string): Promise<RailResult>;
  lockFunds(fromAccountRef: string, amount: number, expiresAt: Date, reference: string): Promise<LockResult>;
  releaseLock(lockId: string): Promise<void>;
  settleLock(lockId: string, splits: Split[]): Promise<RailResult>;

  // Dual Pull Routes & Prepaid Wallet Settlement (v3.0)
  pullFundsNPG(npgCardToken: string, amount: number, idempotencyKey: string): Promise<NPGPullResult>;
  initiateIPSConnect(userId: string, bankCode: string, kycPackJWT: string): Promise<IPSConnectResult>;
  pullFundsIPS(connectionToken: string, amount: number, idempotencyKey: string): Promise<IPSPullResult>;
  paymentPush(payerWalletRef: string, merchantSettlementAccountId: string, amount: number, paymentRef: string): Promise<RailResult>;
  notifySettlement(merchantId: string, amount: number, railRef: string, settlementDate: string): Promise<void>;
}
