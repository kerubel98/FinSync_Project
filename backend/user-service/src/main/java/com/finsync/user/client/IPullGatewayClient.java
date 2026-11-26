package com.finsync.user.client;

import com.finsync.common.domain.Money;

public interface IPullGatewayClient {
    record NPGPullResult(String pullRef, String status, Money amount, String reason) {}
    record IPSConnectResult(String sessionId, String redirectUrl) {}
    record IPSPullResult(String pullRef, String status, String reason) {}

    String tokenizeNPG(String pan, String cvv, String expiry);
    NPGPullResult pullFundsNPG(String npgCardToken, Money amount, String idempotencyKey);
    IPSConnectResult initiateIPSConnect(String userId, String bankCode, String kycPackJWT);
    IPSPullResult pullFundsIPS(String connectionToken, Money amount, String idempotencyKey);
    Money creditPayerLedger(String userId, String pullRef, Money amount, String route);
}
