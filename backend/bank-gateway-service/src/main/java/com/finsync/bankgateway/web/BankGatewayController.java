package com.finsync.bankgateway.web;

import com.finsync.bankgateway.domain.EthSwitchGateway;
import com.finsync.bankgateway.domain.IPaymentRail;
import com.finsync.bankgateway.domain.NPGCardTokenizer;
import com.finsync.common.domain.Money;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;

@RestController
public class BankGatewayController {

    private final EthSwitchGateway gateway;
    private final NPGCardTokenizer tokenizer;

    public BankGatewayController() {
        this.gateway = new EthSwitchGateway();
        this.tokenizer = new NPGCardTokenizer();
    }

    public EthSwitchGateway getGateway() {
        return gateway;
    }

    @GetMapping("/health")
    public ResponseEntity<Map<String, Object>> health() {
        return ResponseEntity.ok(Map.of("status", "UP", "service", "bank-gateway-service", "port", 3002));
    }

    // 1. NPG ATM Card Tokenization (PAN/CVV sanitize-on-entry)
    public record TokenizeRequest(String pan, String cvv, String expiry) {}

    @PostMapping("/api/v1/npg/tokenize")
    public ResponseEntity<?> tokenizeCard(@RequestBody TokenizeRequest req) {
        try {
            String token = tokenizer.tokenize(req.pan(), req.cvv(), req.expiry());
            return ResponseEntity.ok(Map.of("npgCardToken", token));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // 2. NPG Card Fund Pull
    public record NPGPullRequest(String npgCardToken, BigDecimal amount, String idempotencyKey) {}

    @PostMapping("/api/v1/npg/pull")
    public ResponseEntity<?> pullNPG(@RequestBody NPGPullRequest req) {
        if (req.npgCardToken() == null || req.amount() == null || req.idempotencyKey() == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Missing required fields: npgCardToken, amount, idempotencyKey"));
        }
        Money amt = Money.of(req.amount());
        IPaymentRail.NPGPullResult res = gateway.pullFundsNPG(req.npgCardToken(), amt, req.idempotencyKey());
        if ("OK".equals(res.status())) {
            return ResponseEntity.ok(Map.of(
                    "pullRef", res.pullRef(),
                    "status", res.status(),
                    "amount", res.amount().getAmount()
            ));
        } else {
            return ResponseEntity.badRequest().body(Map.of("error", res.reason() != null ? res.reason() : "NPG Pull Failed"));
        }
    }

    // 3. Initiate IPS Digital Account Connect
    public record IPSConnectRequest(String userId, String bankCode, String kycPackJWT) {}

    @PostMapping("/api/v1/ips/connect")
    public ResponseEntity<?> connectIPS(@RequestBody IPSConnectRequest req) {
        if (req.userId() == null || req.bankCode() == null || req.kycPackJWT() == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Missing required fields: userId, bankCode, kycPackJWT"));
        }
        IPaymentRail.IPSConnectResult res = gateway.initiateIPSConnect(req.userId(), req.bankCode(), req.kycPackJWT());
        return ResponseEntity.ok(Map.of(
                "sessionId", res.sessionId(),
                "redirectUrl", res.redirectUrl()
        ));
    }

    // 4. IPS Digital Account Fund Pull
    public record IPSPullRequest(String connectionToken, BigDecimal amount, String idempotencyKey) {}

    @PostMapping("/api/v1/ips/pull")
    public ResponseEntity<?> pullIPS(@RequestBody IPSPullRequest req) {
        if (req.connectionToken() == null || req.amount() == null || req.idempotencyKey() == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Missing required fields: connectionToken, amount, idempotencyKey"));
        }
        Money amt = Money.of(req.amount());
        IPaymentRail.IPSPullResult res = gateway.pullFundsIPS(req.connectionToken(), amt, req.idempotencyKey());
        if ("PENDING".equals(res.status())) {
            return ResponseEntity.ok(Map.of("pullRef", res.pullRef(), "status", res.status()));
        } else {
            return ResponseEntity.badRequest().body(Map.of("error", res.reason() != null ? res.reason() : "IPS Pull Failed"));
        }
    }

    // 5. Payment Push to Merchant Settlement Account
    public record PaymentPushRequest(String payerWalletRef, String merchantSettlementAccountId, BigDecimal amount, String paymentRef) {}

    @PostMapping("/api/v1/bank/payment-push")
    public ResponseEntity<?> paymentPush(@RequestBody PaymentPushRequest req) {
        if (req.payerWalletRef() == null || req.merchantSettlementAccountId() == null || req.amount() == null || req.paymentRef() == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Missing required fields: payerWalletRef, merchantSettlementAccountId, amount, paymentRef"));
        }
        Money amt = Money.of(req.amount());
        IPaymentRail.RailResult res = gateway.paymentPush(req.payerWalletRef(), req.merchantSettlementAccountId(), amt, req.paymentRef());
        if (res.ok()) {
            return ResponseEntity.ok(Map.of("ok", true, "railRef", res.railRef()));
        } else {
            return ResponseEntity.badRequest().body(Map.of("ok", false, "reason", res.reason()));
        }
    }

    // 6. Bank Escrow Lock
    public record LockRequest(String fromAccountRef, BigDecimal amount, Instant expiresAt, String reference) {}

    @PostMapping("/api/v1/bank/lock")
    public ResponseEntity<?> lockFunds(@RequestBody LockRequest req) {
        Money amt = Money.of(req.amount());
        gateway.fundAccount(req.fromAccountRef(), amt); // ensure sandbox has funds
        IPaymentRail.LockResult res = gateway.lockFunds(req.fromAccountRef(), amt, req.expiresAt() != null ? req.expiresAt() : Instant.now().plusSeconds(3600), req.reference());
        if ("LOCKED".equals(res.status())) {
            return ResponseEntity.ok(Map.of("lockId", res.lockId(), "status", res.status()));
        } else {
            return ResponseEntity.badRequest().body(Map.of("status", res.status(), "reason", res.reason()));
        }
    }

    // 7. Settle Split
    public record SettleSplitRequest(String lockId, List<SplitDto> splits) {
        public record SplitDto(String recipientAccountId, BigDecimal amount, String purpose) {}
    }

    @PostMapping("/api/v1/bank/settle-split")
    public ResponseEntity<?> settleSplit(@RequestBody SettleSplitRequest req) {
        List<IPaymentRail.Split> splits = req.splits().stream()
                .map(s -> new IPaymentRail.Split(s.recipientAccountId(), Money.of(s.amount()), s.purpose()))
                .toList();
        IPaymentRail.RailResult res = gateway.settleLock(req.lockId(), splits);
        if (res.ok()) {
            return ResponseEntity.ok(Map.of("ok", true, "railRef", res.railRef()));
        } else {
            return ResponseEntity.badRequest().body(Map.of("ok", false, "reason", res.reason()));
        }
    }

    // 8. Unlock Funds
    public record UnlockRequest(String lockId) {}

    @PostMapping("/api/v1/bank/unlock")
    public ResponseEntity<?> unlockFunds(@RequestBody UnlockRequest req) {
        gateway.releaseLock(req.lockId());
        return ResponseEntity.ok(Map.of("ok", true, "unlocked", true));
    }
}
