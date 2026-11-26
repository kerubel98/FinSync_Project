import { createHmac, randomUUID, timingSafeEqual } from "crypto";
import { IPaymentRail, IPSConnectResult, IPSPullResult, LockResult, NPGPullResult, RailResult, Split } from "./ipayment-rail";

export type EthSwitchMode = "SIMULATED_SANDBOX" | "HTTP_ENDPOINT";
export type SplitSettlementStrategy = "NATIVE" | "CLEARING_POOL_FALLBACK";

export interface EthSwitchConfig {
  mode: EthSwitchMode;
  endpointUrl?: string;
  apiKey?: string;
  clearingPoolAccountId?: string;
  splitStrategy?: SplitSettlementStrategy;
  timeoutMs?: number;
}

interface SandboxLock {
  lockId: string;
  fromAccountRef: string;
  amount: number;
  expiresAt: Date;
  reference: string;
  open: boolean;
}

const toCents = (n: number) => Math.round(n * 100);
const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * EthSwitchGateway (DIP): Production-ready gateway coordinating payments, fund holds,
 * and settlements through EthSwitch. Supports simulated sandbox mode for CI/offline testing
 * and live HTTP sandbox endpoints. Also provides the Phase 0 Clearing Pool contingency fallback.
 */
export class EthSwitchGateway implements IPaymentRail {
  private readonly mode: EthSwitchMode;
  private readonly endpointUrl: string;
  private readonly apiKey: string;
  private readonly clearingPoolAccountId: string;
  private readonly splitStrategy: SplitSettlementStrategy;
  private readonly timeoutMs: number;

  // Sandbox simulation state
  private balances = new Map<string, number>();
  private activeLocks = new Map<string, SandboxLock>();
  private approvedAccounts = new Set<string>();
  private processedPullKeys = new Set<string>();
  private usedPaymentRefs = new Set<string>();
  private ipsConnectSessions = new Map<string, { userId: string; bankCode: string; kycPackJWT: string }>();
  private pendingIpsPulls = new Map<string, { amount: number; connectionToken: string }>();

  /** Verify EthSwitch HMAC-SHA256 webhook signature (constant-time). */
  static verifyWebhookSignature(rawPayload: string, signatureHex: string, secret: string): boolean {
    if (!signatureHex || !secret) return false;
    const expected = createHmac("sha256", secret).update(rawPayload).digest("hex");
    const a = Buffer.from(expected, "hex");
    const b = Buffer.from(signatureHex, "hex");
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }

  constructor(config: EthSwitchConfig = { mode: "SIMULATED_SANDBOX" }) {
    this.mode = config.mode;
    this.endpointUrl = config.endpointUrl ?? "https://sandbox.ethswitch.et/api/v1";
    this.apiKey = config.apiKey ?? "dev-sandbox-key";
    this.clearingPoolAccountId = config.clearingPoolAccountId ?? "ETHSWITCH_FINSYNC_CLEARING_POOL";
    this.splitStrategy = config.splitStrategy ?? "NATIVE";
    this.timeoutMs = config.timeoutMs ?? 5000;
  }

  // --- Sandbox Simulation Helpers ---
  fundAccount(accountRef: string, amount: number): void {
    this.balances.set(accountRef, (this.balances.get(accountRef) ?? 0) + amount);
  }

  balanceOf(accountRef: string): number {
    return this.balances.get(accountRef) ?? 0;
  }

  registerApprovedAccount(bankReference: string): void {
    this.approvedAccounts.add(bankReference);
  }

  // --- IPaymentRail Methods ---

  async requestAccountApproval(userId: string, bankCode: string, bankReference: string): Promise<"PENDING" | "APPROVED" | "REJECTED"> {
    if (this.mode === "SIMULATED_SANDBOX") {
      // Simulate bank-level KYC and account validity check
      if (bankReference.startsWith("INVALID") || bankReference.startsWith("REJECT")) {
        return "REJECTED";
      }
      this.approvedAccounts.add(bankReference);
      return "APPROVED";
    }

    // HTTP Endpoint implementation
    try {
      const resp = await fetch(`${this.endpointUrl}/accounts/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${this.apiKey}` },
        body: JSON.stringify({ userId, bankCode, bankReference }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!resp.ok) return "REJECTED";
      const data = await resp.json() as { status: "PENDING" | "APPROVED" | "REJECTED" };
      return data.status ?? "PENDING";
    } catch {
      return "REJECTED";
    }
  }

  async pay(fromAccountRef: string, toAccountId: string, amount: number, reference: string): Promise<RailResult> {
    if (amount <= 0) return { ok: false, reason: "Amount must be positive" };

    if (this.mode === "SIMULATED_SANDBOX") {
      const fromBal = this.balanceOf(fromAccountRef);
      if (fromBal < amount) return { ok: false, reason: "Insufficient balance at payer bank" };

      this.balances.set(fromAccountRef, fromBal - amount);
      this.fundAccount(toAccountId, amount);
      return { ok: true, railRef: `ethswitch-tx-${reference}` };
    }

    try {
      const resp = await fetch(`${this.endpointUrl}/transfers/push`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${this.apiKey}` },
        body: JSON.stringify({ from: fromAccountRef, to: toAccountId, amount, reference }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      const data = await resp.json() as { success: boolean; transactionRef?: string; error?: string };
      return data.success ? { ok: true, railRef: data.transactionRef } : { ok: false, reason: data.error ?? "Payment rejected by switch" };
    } catch (err: any) {
      return { ok: false, reason: err.message ?? "Network timeout connecting to EthSwitch" };
    }
  }

  async lockFunds(fromAccountRef: string, amount: number, expiresAt: Date, reference: string): Promise<LockResult> {
    if (amount <= 0) return { lockId: "", status: "FAILED", reason: "Invalid amount" };

    if (this.mode === "SIMULATED_SANDBOX") {
      const fromBal = this.balanceOf(fromAccountRef);
      if (fromBal < amount) return { lockId: "", status: "FAILED", reason: "Insufficient funds for hold" };

      this.balances.set(fromAccountRef, fromBal - amount);
      const lockId = `es-lock-${randomUUID()}`;
      this.activeLocks.set(lockId, {
        lockId,
        fromAccountRef,
        amount,
        expiresAt,
        reference,
        open: true,
      });
      return { lockId, status: "LOCKED" };
    }

    try {
      const resp = await fetch(`${this.endpointUrl}/funds/lock`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${this.apiKey}` },
        body: JSON.stringify({ from: fromAccountRef, amount, expiresAt: expiresAt.toISOString(), reference }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      const data = await resp.json() as { lockId?: string; status: "LOCKED" | "FAILED"; message?: string };
      return { lockId: data.lockId ?? "", status: data.status, reason: data.message };
    } catch (err: any) {
      return { lockId: "", status: "FAILED", reason: err.message ?? "Switch timeout" };
    }
  }

  async releaseLock(lockId: string): Promise<void> {
    if (this.mode === "SIMULATED_SANDBOX") {
      const lock = this.activeLocks.get(lockId);
      if (!lock || !lock.open) return;
      lock.open = false;
      this.fundAccount(lock.fromAccountRef, lock.amount);
      return;
    }

    try {
      await fetch(`${this.endpointUrl}/funds/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${this.apiKey}` },
        body: JSON.stringify({ lockId }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      // release timeout handled by reconciliation
    }
  }

  async settleLock(lockId: string, splits: Split[]): Promise<RailResult> {
    const totalSplitCents = splits.reduce((acc, s) => acc + toCents(s.amount), 0);

    if (this.mode === "SIMULATED_SANDBOX") {
      const lock = this.activeLocks.get(lockId);
      if (!lock || !lock.open) return { ok: false, reason: "Lock is not open or does not exist" };
      if (toCents(lock.amount) !== totalSplitCents) return { ok: false, reason: "Splits sum does not balance locked amount" };

      lock.open = false;

      if (this.splitStrategy === "CLEARING_POOL_FALLBACK") {
        // Fallback strategy: Move locked funds to the EthSwitch Clearing Pool omnibus account,
        // then disburse to individual recipient accounts.
        this.fundAccount(this.clearingPoolAccountId, lock.amount);
        const poolBal = this.balanceOf(this.clearingPoolAccountId);
        this.balances.set(this.clearingPoolAccountId, poolBal - lock.amount);
        for (const s of splits) {
          this.fundAccount(s.recipientAccountId, s.amount);
        }
        return { ok: true, railRef: `clearing-pool-settled-${lockId}` };
      }

      // Native multi-split settlement:
      for (const s of splits) {
        this.fundAccount(s.recipientAccountId, s.amount);
      }
      return { ok: true, railRef: `native-split-settled-${lockId}` };
    }

    try {
      const resp = await fetch(`${this.endpointUrl}/funds/settle-split`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${this.apiKey}` },
        body: JSON.stringify({ lockId, splits, strategy: this.splitStrategy }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      const data = await resp.json() as { success: boolean; settlementRef?: string; error?: string };
      return data.success ? { ok: true, railRef: data.settlementRef } : { ok: false, reason: data.error };
    } catch (err: any) {
      return { ok: false, reason: err.message ?? "EthSwitch settle-split communication error" };
    }
  }

  // --- Dual Pull Routes & Prepaid Wallet Settlement (v3.0) ---

  async pullFundsNPG(npgCardToken: string, amount: number, idempotencyKey: string): Promise<NPGPullResult> {
    const rounded = round2(amount);
    if (!npgCardToken || rounded <= 0 || !idempotencyKey) {
      return { pullRef: "", status: "FAILED", amount: 0, reason: "npgCardToken, positive amount, and idempotencyKey are required" };
    }

    if (this.mode === "SIMULATED_SANDBOX") {
      if (this.processedPullKeys.has(idempotencyKey)) {
        return { pullRef: "", status: "FAILED", amount: 0, reason: "Duplicate idempotencyKey" };
      }
      if (npgCardToken.includes("DECLINE")) {
        return { pullRef: "", status: "FAILED", amount: 0, reason: "Card pull declined by issuer" };
      }
      this.processedPullKeys.add(idempotencyKey);
      const pullRef = `es-npg-pull-${randomUUID()}`;
      this.fundAccount("ETHSWITCH_SETTLEMENT_POOL", rounded);
      return { pullRef, status: "OK", amount: rounded };
    }

    try {
      const resp = await fetch(`${this.endpointUrl}/npg/card/pull`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${this.apiKey}` },
        body: JSON.stringify({ npgCardToken, amount: rounded, idempotencyKey }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      const data = (await resp.json()) as { pullRef?: string; status?: "OK" | "FAILED"; amount?: number; error?: string };
      if (!resp.ok || data.status !== "OK" || !data.pullRef) {
        return { pullRef: "", status: "FAILED", amount: 0, reason: data.error ?? "NPG pull failed" };
      }
      return { pullRef: data.pullRef, status: "OK", amount: round2(data.amount ?? rounded) };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "NPG pull network error";
      return { pullRef: "", status: "FAILED", amount: 0, reason: msg };
    }
  }

  async initiateIPSConnect(userId: string, bankCode: string, kycPackJWT: string): Promise<IPSConnectResult> {
    if (!userId || !bankCode || !kycPackJWT) {
      throw new Error("userId, bankCode, and kycPackJWT are required");
    }

    if (this.mode === "SIMULATED_SANDBOX") {
      const sessionId = `es-ips-sess-${randomUUID()}`;
      this.ipsConnectSessions.set(sessionId, { userId, bankCode, kycPackJWT });
      return {
        sessionId,
        redirectUrl: `https://ips.ethswitch.et/connect/auth?session=${encodeURIComponent(sessionId)}&bank=${encodeURIComponent(bankCode)}`,
      };
    }

    const resp = await fetch(`${this.endpointUrl}/ips/connect/initiate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${this.apiKey}` },
      body: JSON.stringify({ userId, bankCode, kycPackJWT }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!resp.ok) throw new Error("Failed to initiate IPS connect");
    const data = (await resp.json()) as { sessionId?: string; redirectUrl?: string };
    if (!data.sessionId || !data.redirectUrl) throw new Error("Invalid IPS connect response");
    return { sessionId: data.sessionId, redirectUrl: data.redirectUrl };
  }

  async pullFundsIPS(connectionToken: string, amount: number, idempotencyKey: string): Promise<IPSPullResult> {
    const rounded = round2(amount);
    if (!connectionToken || rounded <= 0 || !idempotencyKey) {
      return { pullRef: "", status: "FAILED", reason: "connectionToken, positive amount, and idempotencyKey are required" };
    }

    if (this.mode === "SIMULATED_SANDBOX") {
      if (this.processedPullKeys.has(idempotencyKey)) {
        return { pullRef: "", status: "FAILED", reason: "Duplicate idempotencyKey" };
      }
      this.processedPullKeys.add(idempotencyKey);
      const pullRef = `es-ips-pull-${randomUUID()}`;
      this.pendingIpsPulls.set(pullRef, { amount: rounded, connectionToken });
      return { pullRef, status: "PENDING" };
    }

    try {
      const resp = await fetch(`${this.endpointUrl}/ips/pull`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${this.apiKey}` },
        body: JSON.stringify({ connectionToken, amount: rounded, idempotencyKey }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      const data = (await resp.json()) as { pullRef?: string; status?: "PENDING" | "FAILED"; error?: string };
      if (!resp.ok || data.status !== "PENDING" || !data.pullRef) {
        return { pullRef: "", status: "FAILED", reason: data.error ?? "IPS pull rejected" };
      }
      return { pullRef: data.pullRef, status: "PENDING" };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "IPS pull network error";
      return { pullRef: "", status: "FAILED", reason: msg };
    }
  }

  async paymentPush(
    payerWalletRef: string,
    merchantSettlementAccountId: string,
    amount: number,
    paymentRef: string
  ): Promise<RailResult> {
    const rounded = round2(amount);
    if (!payerWalletRef || !merchantSettlementAccountId || rounded <= 0 || !paymentRef) {
      return { ok: false, reason: "Invalid paymentPush parameters" };
    }

    if (this.mode === "SIMULATED_SANDBOX") {
      // Guard 2: Nonce / paymentRef single-use check
      if (this.usedPaymentRefs.has(paymentRef)) {
        return { ok: false, reason: "Duplicate paymentRef nonce rejected by EthSwitch" };
      }
      this.usedPaymentRefs.add(paymentRef);
      this.fundAccount(merchantSettlementAccountId, rounded);
      return { ok: true, railRef: `es-push-${paymentRef}` };
    }

    try {
      const resp = await fetch(`${this.endpointUrl}/transfers/push`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${this.apiKey}` },
        body: JSON.stringify({
          from: payerWalletRef,
          to: merchantSettlementAccountId,
          amount: rounded,
          reference: paymentRef,
        }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      const data = (await resp.json()) as { success?: boolean; transactionRef?: string; error?: string };
      return data.success
        ? { ok: true, railRef: data.transactionRef }
        : { ok: false, reason: data.error ?? "Payment push rejected by EthSwitch" };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "EthSwitch paymentPush timeout";
      return { ok: false, reason: msg };
    }
  }

  async notifySettlement(_merchantId: string, _amount: number, _railRef: string, _settlementDate: string): Promise<void> {
    // Handled via inbound settlement webhook + ledger reconciliation
  }
}
