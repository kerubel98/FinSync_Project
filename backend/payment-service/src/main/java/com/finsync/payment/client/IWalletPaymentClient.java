package com.finsync.payment.client;

import com.finsync.common.domain.Money;

public interface IWalletPaymentClient {
    record PushResult(boolean ok, String railRef, String reason) {
        public static PushResult success(String railRef) {
            return new PushResult(true, railRef, null);
        }
        public static PushResult failure(String reason) {
            return new PushResult(false, null, reason);
        }
    }

    Money getPayerBalance(String userId);
    PushResult paymentPush(String payerWalletRef, String merchantSettlementAccountId, Money amount, String paymentRef);
    Money debitPayerWallet(String userId, String paymentId, Money amount);
    default Money creditPayerWallet(String userId, String paymentId, Money amount) {
        return Money.ZERO;
    }
}
