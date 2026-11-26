package com.finsync.bankgateway.domain;

import com.finsync.common.domain.Money;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * EthSwitch Gateway Implementation (INV-1).
 * Banks hold all user and settlement funds; EthSwitch coordinates interbank clearing.
 */
public class EthSwitchGateway implements IPaymentRail {

    public record SandboxLock(
            String lockId,
            String fromAccountRef,
            Money amount,
            Instant expiresAt,
            String reference,
            boolean open
    ) {}

    private final Map<String, Money> balances = new ConcurrentHashMap<>();
    private final Map<String, SandboxLock> activeLocks = new ConcurrentHashMap<>();
    private final Set<String> approvedAccounts = ConcurrentHashMap.newKeySet();
    private final Set<String> processedPullKeys = ConcurrentHashMap.newKeySet();
    private final Set<String> usedPaymentRefs = ConcurrentHashMap.newKeySet();

    public static boolean verifyWebhookSignature(String rawPayload, String signatureHex, String secret) {
        if (signatureHex == null || secret == null || signatureHex.isBlank() || secret.isBlank()) {
            return false;
        }
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            byte[] expected = mac.doFinal(rawPayload.getBytes(StandardCharsets.UTF_8));
            byte[] provided = HexFormat.of().parseHex(signatureHex);
            return MessageDigest.isEqual(expected, provided);
        } catch (Exception e) {
            return false;
        }
    }

    public void fundAccount(String accountRef, Money amount) {
        balances.merge(accountRef, amount, Money::plus);
    }

    public Money balanceOf(String accountRef) {
        return balances.getOrDefault(accountRef, Money.ZERO);
    }

    public void registerApprovedAccount(String bankReference) {
        approvedAccounts.add(bankReference);
    }

    @Override
    public String requestAccountApproval(String userId, String bankCode, String bankReference) {
        if (bankReference.startsWith("INVALID") || bankReference.startsWith("REJECT")) {
            return "REJECTED";
        }
        approvedAccounts.add(bankReference);
        return "APPROVED";
    }

    @Override
    public RailResult pay(String fromAccountRef, String toAccountId, Money amount, String reference) {
        Money bal = balanceOf(fromAccountRef);
        if (bal.compareTo(amount) < 0) {
            return RailResult.failure("Insufficient funds on rail");
        }
        balances.put(fromAccountRef, bal.minus(amount));
        balances.merge(toAccountId, amount, Money::plus);
        return RailResult.success("ETH-PAY-" + UUID.randomUUID().toString().substring(0, 8));
    }

    @Override
    public LockResult lockFunds(String fromAccountRef, Money amount, Instant expiresAt, String reference) {
        Money bal = balanceOf(fromAccountRef);
        if (bal.compareTo(amount) < 0) {
            return LockResult.failed("Insufficient funds to lock");
        }
        balances.put(fromAccountRef, bal.minus(amount));
        String lockId = "LOCK-" + UUID.randomUUID().toString().substring(0, 8);
        activeLocks.put(lockId, new SandboxLock(lockId, fromAccountRef, amount, expiresAt, reference, true));
        return LockResult.locked(lockId);
    }

    @Override
    public void releaseLock(String lockId) {
        SandboxLock lock = activeLocks.remove(lockId);
        if (lock != null && lock.open()) {
            balances.merge(lock.fromAccountRef(), lock.amount(), Money::plus);
        }
    }

    @Override
    public RailResult settleLock(String lockId, List<Split> splits) {
        SandboxLock lock = activeLocks.get(lockId);
        if (lock == null || !lock.open()) {
            return RailResult.failure("Lock not found or already closed");
        }
        Money splitSum = Money.ZERO;
        for (Split s : splits) {
            splitSum = splitSum.plus(s.amount());
        }
        if (splitSum.compareTo(lock.amount()) > 0) {
            return RailResult.failure("Split total exceeds locked amount");
        }

        for (Split s : splits) {
            balances.merge(s.recipientAccountId(), s.amount(), Money::plus);
        }
        Money remainder = lock.amount().minus(splitSum);
        if (remainder.isPositive()) {
            balances.merge(lock.fromAccountRef(), remainder, Money::plus);
        }

        activeLocks.remove(lockId);
        return RailResult.success("ETH-SETTLE-" + UUID.randomUUID().toString().substring(0, 8));
    }

    @Override
    public NPGPullResult pullFundsNPG(String npgCardToken, Money amount, String idempotencyKey) {
        if (!processedPullKeys.add(idempotencyKey)) {
            return NPGPullResult.failed("Duplicate idempotency key");
        }
        if (npgCardToken.contains("reject") || npgCardToken.contains("fail")) {
            return NPGPullResult.failed("Card declined by issuer");
        }
        String pullRef = "PULL-NPG-" + UUID.randomUUID().toString().substring(0, 8);
        return NPGPullResult.ok(pullRef, amount);
    }

    @Override
    public IPSConnectResult initiateIPSConnect(String userId, String bankCode, String kycPackJWT) {
        String sessionId = "IPS-SESS-" + UUID.randomUUID().toString().substring(0, 8);
        String redirectUrl = "https://sandbox.ethswitch.et/ips/authorize?session=" + sessionId;
        return new IPSConnectResult(sessionId, redirectUrl);
    }

    @Override
    public IPSPullResult pullFundsIPS(String connectionToken, Money amount, String idempotencyKey) {
        if (!processedPullKeys.add(idempotencyKey)) {
            return IPSPullResult.failed("Duplicate idempotency key");
        }
        if (connectionToken.contains("invalid") || connectionToken.contains("revoked")) {
            return IPSPullResult.failed("Invalid connection token");
        }
        String pullRef = "PULL-IPS-" + UUID.randomUUID().toString().substring(0, 8);
        return IPSPullResult.pending(pullRef);
    }

    @Override
    public RailResult paymentPush(String payerWalletRef, String merchantSettlementAccountId, Money amount, String paymentRef) {
        if (!usedPaymentRefs.add(paymentRef)) {
            return RailResult.failure("Duplicate paymentRef");
        }
        return RailResult.success("ETH-PUSH-" + UUID.randomUUID().toString().substring(0, 8));
    }

    @Override
    public void notifySettlement(String merchantId, Money amount, String railRef, String settlementDate) {
        // Log or forward settlement
    }
}
