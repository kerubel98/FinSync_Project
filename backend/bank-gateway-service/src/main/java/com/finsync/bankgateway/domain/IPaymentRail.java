package com.finsync.bankgateway.domain;

import com.finsync.common.domain.Money;

import java.time.Instant;
import java.util.List;

/**
 * Payment Rail Dependency Inversion Interface (DIP, INV-1).
 * Isolates banking custody and rails from FinSync application services.
 */
public interface IPaymentRail {

    record Split(String recipientAccountId, Money amount, String purpose) {}
    record RailResult(boolean ok, String railRef, String reason) {
        public static RailResult success(String railRef) {
            return new RailResult(true, railRef, null);
        }
        public static RailResult failure(String reason) {
            return new RailResult(false, null, reason);
        }
    }
    record LockResult(String lockId, String status, String reason) {
        public static LockResult locked(String lockId) {
            return new LockResult(lockId, "LOCKED", null);
        }
        public static LockResult failed(String reason) {
            return new LockResult(null, "FAILED", reason);
        }
    }
    record NPGPullResult(String pullRef, String status, Money amount, String reason) {
        public static NPGPullResult ok(String pullRef, Money amount) {
            return new NPGPullResult(pullRef, "OK", amount, null);
        }
        public static NPGPullResult failed(String reason) {
            return new NPGPullResult(null, "FAILED", Money.ZERO, reason);
        }
    }
    record IPSConnectResult(String sessionId, String redirectUrl) {}
    record IPSPullResult(String pullRef, String status, String reason) {
        public static IPSPullResult pending(String pullRef) {
            return new IPSPullResult(pullRef, "PENDING", null);
        }
        public static IPSPullResult failed(String reason) {
            return new IPSPullResult(null, "FAILED", reason);
        }
    }

    String requestAccountApproval(String userId, String bankCode, String bankReference);
    RailResult pay(String fromAccountRef, String toAccountId, Money amount, String reference);
    LockResult lockFunds(String fromAccountRef, Money amount, Instant expiresAt, String reference);
    void releaseLock(String lockId);
    RailResult settleLock(String lockId, List<Split> splits);

    // Dual-route fund pull & prepaid wallet settlement (v3.1)
    NPGPullResult pullFundsNPG(String npgCardToken, Money amount, String idempotencyKey);
    IPSConnectResult initiateIPSConnect(String userId, String bankCode, String kycPackJWT);
    IPSPullResult pullFundsIPS(String connectionToken, Money amount, String idempotencyKey);
    RailResult paymentPush(String payerWalletRef, String merchantSettlementAccountId, Money amount, String paymentRef);
    void notifySettlement(String merchantId, Money amount, String railRef, String settlementDate);
}
