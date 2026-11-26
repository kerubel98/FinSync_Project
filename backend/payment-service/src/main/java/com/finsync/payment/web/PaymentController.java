package com.finsync.payment.web;

import com.finsync.common.domain.Money;
import com.finsync.crypto.AsymmetricQRTokenService;
import com.finsync.payment.client.IWalletPaymentClient;
import com.finsync.payment.domain.*;
import com.finsync.payment.infrastructure.nonce.INonceStore;
import com.finsync.payment.infrastructure.outbox.OutboxEvent;
import com.finsync.payment.infrastructure.outbox.PostgresOutboxRepository;
import com.finsync.payment.infrastructure.persistence.PostgresPaymentRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.security.KeyPair;
import java.time.Instant;
import java.util.*;

@RestController
public class PaymentController {

    private final PostgresPaymentRepository repo;
    private final AsymmetricQRTokenService asymmetricQR;
    private final INonceStore nonceStore;
    private final PostgresOutboxRepository outbox;
    private IWalletPaymentClient walletClient;

    @Autowired
    public PaymentController(
            PostgresPaymentRepository repo,
            INonceStore nonceStore,
            PostgresOutboxRepository outbox
    ) {
        this.repo = repo;
        this.nonceStore = nonceStore;
        this.outbox = outbox;
        KeyPair keyPair = AsymmetricQRTokenService.generateKeyPair();
        this.asymmetricQR = new AsymmetricQRTokenService(keyPair);
        this.walletClient = new DefaultMockWalletClient();
    }

    public PaymentController(
            PostgresPaymentRepository repo,
            AsymmetricQRTokenService asymmetricQR,
            INonceStore nonceStore,
            PostgresOutboxRepository outbox,
            IWalletPaymentClient walletClient
    ) {
        this.repo = repo;
        this.asymmetricQR = asymmetricQR;
        this.nonceStore = nonceStore;
        this.outbox = outbox;
        this.walletClient = walletClient != null ? walletClient : new DefaultMockWalletClient();
    }

    public void setWalletClient(IWalletPaymentClient walletClient) {
        this.walletClient = walletClient;
    }

    public AsymmetricQRTokenService getAsymmetricQR() {
        return asymmetricQR;
    }

    @GetMapping("/health")
    public ResponseEntity<Map<String, Object>> health() {
        return ResponseEntity.ok(Map.of("status", "UP", "service", "payment-service", "signingMode", "ASYMMETRIC_ECDSA"));
    }

    @GetMapping("/api/v1/payments/public-key")
    public ResponseEntity<Map<String, Object>> getPublicKey() {
        String pem = AsymmetricQRTokenService.exportPublicKeyToPem(asymmetricQR.getPublicKey());
        return ResponseEntity.ok(Map.of(
                "algorithm", "ES256",
                "curve", "P-256",
                "publicKeyPem", pem
        ));
    }

    // 1. Create Payment Request
    public record CreatePaymentDto(
            String merchantId,
            String destinationAccountId,
            String mode,
            CreatedByDto createdBy,
            List<ItemOrderDto> items
    ) {
        public record CreatedByDto(String role, String id) {}
        public record ItemOrderDto(String itemId, int qty) {}
    }

    @PostMapping("/api/v1/payments")
    public ResponseEntity<?> createPayment(@RequestBody CreatePaymentDto req) {
        if (req.merchantId() == null || req.destinationAccountId() == null || req.items() == null || req.createdBy() == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Missing required fields: merchantId, destinationAccountId, items, createdBy"));
        }

        Set<String> registeredAccounts = repo.fetchMerchantAccounts(req.merchantId());
        // Beneficiary Lockdown check (INV-2)
        if (!registeredAccounts.contains(req.destinationAccountId())) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of(
                    "error", "Beneficiary lockdown: destination account " + req.destinationAccountId() + " is not a registered account for merchant " + req.merchantId()
            ));
        }

        List<PaymentRequest.ItemOrder> items = req.items().stream()
                .map(i -> new PaymentRequest.ItemOrder(i.itemId(), i.qty()))
                .toList();

        try {
            PaymentRequest.CreateParams params = new PaymentRequest.CreateParams(
                    req.merchantId(),
                    req.destinationAccountId(),
                    registeredAccounts,
                    new PaymentRequest.CreatedBy(Role.valueOf(req.createdBy().role()), req.createdBy().id()),
                    PaymentMode.valueOf(req.mode() != null ? req.mode() : "CART"),
                    items,
                    repo
            );

            PaymentRequest pr = PaymentRequest.create(params);
            repo.save(pr);

            outbox.save(new OutboxEvent("PAYMENT", pr.getPaymentId(), "PAYMENT_CREATED", "{\"paymentId\":\"" + pr.getPaymentId() + "\"}"));

            return ResponseEntity.status(HttpStatus.CREATED).body(paymentToMap(pr));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // 2. Get Payment Details
    @GetMapping("/api/v1/payments/{paymentId}")
    public ResponseEntity<?> getPayment(@PathVariable("paymentId") String paymentId) {
        Optional<PaymentRequest> pr = repo.findPaymentById(paymentId);
        if (pr.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Payment not found"));
        }
        return ResponseEntity.ok(paymentToMap(pr.get()));
    }

    // 3. Submit for Approval
    @PostMapping("/api/v1/payments/{paymentId}/submit-approval")
    public ResponseEntity<?> submitApproval(@PathVariable("paymentId") String paymentId) {
        Optional<PaymentRequest> prOpt = repo.findPaymentById(paymentId);
        if (prOpt.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Payment not found"));
        }
        PaymentRequest pr = prOpt.get();
        try {
            pr.submitForApproval();
            repo.save(pr);
            return ResponseEntity.ok(Map.of("paymentId", pr.getPaymentId(), "status", pr.getStatus().name()));
        } catch (IllegalStateException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // 4. Approve & Issue QR (INV-4)
    public record ApproveDto(String role) {}

    @PostMapping("/api/v1/payments/{paymentId}/approve")
    public ResponseEntity<?> approvePayment(@PathVariable("paymentId") String paymentId, @RequestBody(required = false) ApproveDto req) {
        Optional<PaymentRequest> prOpt = repo.findPaymentById(paymentId);
        if (prOpt.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Payment not found"));
        }
        PaymentRequest pr = prOpt.get();
        try {
            Role role = req != null && req.role() != null ? Role.valueOf(req.role()) : Role.MERCHANT;
            var tokenInfo = asymmetricQR.issuePaymentToken(pr.getPaymentId(), pr.getMerchantId(), 180, Instant.now());
            pr.approve(role, new PaymentRequest.SignedQR(tokenInfo.token(), tokenInfo.expiresAt()));
            repo.save(pr);
            return ResponseEntity.ok(paymentToMap(pr));
        } catch (IllegalArgumentException | IllegalStateException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // 5. Pay Payment Request (INV-4 asymmetric verification, Guard 1 balance, Guard 2 single-use nonce)
    public record PayDto(String payerId, String bankAccountId, String token, String source, String paymentRef) {}

    @PostMapping("/api/v1/payments/{paymentId}/pay")
    public ResponseEntity<?> payPayment(
            @PathVariable("paymentId") String paymentId,
            @RequestBody PayDto req,
            @RequestHeader(value = "Authorization", required = false) String authHeader
    ) {
        Optional<PaymentRequest> prOpt = repo.findPaymentById(paymentId);
        if (prOpt.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Payment not found"));
        }
        PaymentRequest pr = prOpt.get();

        if (req.payerId() == null || req.bankAccountId() == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Missing required fields: payerId, bankAccountId"));
        }

        if ("WALLET".equalsIgnoreCase(req.source())) {
            if (authHeader == null || !authHeader.startsWith("Bearer ")) {
                return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("error", "Valid Bearer token matching payerId is required for WALLET payments"));
            }
        }

        if (req.token() == null || req.token().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Asymmetric QR token is required to execute payment"));
        }

        // Cryptographic verification (INV-4)
        var verifyResult = asymmetricQR.verifyToken(req.token(), Instant.now());
        if (verifyResult instanceof AsymmetricQRTokenService.ValidationResult.Failure fail) {
            return ResponseEntity.badRequest().body(Map.of("error", "Invalid QR token: " + fail.reason()));
        }

        var success = (AsymmetricQRTokenService.ValidationResult.Success) verifyResult;
        if (!pr.getPaymentId().equals(success.payload().ref())) {
            return ResponseEntity.badRequest().body(Map.of("error", "QR token payment reference does not match this payment request"));
        }
        if (!pr.getMerchantId().equals(success.payload().merchantId())) {
            return ResponseEntity.badRequest().body(Map.of("error", "QR token merchant does not match payment merchant"));
        }

        // Invalidate single-use QR nonce atomically in Redis (INV-4)
        if (!nonceStore.consume("qr-nonce:" + success.payload().nonce(), 900)) {
            return ResponseEntity.badRequest().body(Map.of("error", "Invalid QR token: REPLAYED"));
        }

        if ("WALLET".equalsIgnoreCase(req.source())) {
            String ref = req.paymentRef() != null ? req.paymentRef() : pr.getPaymentId();

            // Guard 1: Pre-check PAYER_BALANCE >= pr.total
            Money available = walletClient.getPayerBalance(req.payerId());
            if (available.compareTo(pr.getTotal()) < 0) {
                return ResponseEntity.badRequest().body(Map.of(
                        "error", "Insufficient PAYER_BALANCE: available " + available + ", required " + pr.getTotal()
                ));
            }

            // Guard 2: Single-use paymentRef nonce
            if (!nonceStore.consume("wallet-pay:" + ref, 900)) {
                return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", "Duplicate paymentRef nonce: " + ref));
            }

            Money newBal = walletClient.debitPayerWallet(req.payerId(), pr.getPaymentId(), pr.getTotal());
            var pushRes = walletClient.paymentPush(req.bankAccountId(), pr.getDestinationAccountId(), pr.getTotal(), ref);
            if (!pushRes.ok()) {
                walletClient.creditPayerWallet(req.payerId(), "comp-" + ref, pr.getTotal());
                return ResponseEntity.badRequest().body(Map.of("error", pushRes.reason() != null ? pushRes.reason() : "EthSwitch payment push rejected"));
            }

            pr.markPaid(req.payerId(), req.bankAccountId(), Instant.now());
            repo.save(pr);

            outbox.save(new OutboxEvent("PAYMENT", pr.getPaymentId(), "PAYMENT_PAID", "{\"paymentId\":\"" + pr.getPaymentId() + "\",\"railRef\":\"" + pushRes.railRef() + "\"}"));

            return ResponseEntity.ok(Map.of(
                    "paymentId", pr.getPaymentId(),
                    "status", pr.getStatus().name(),
                    "paidBy", pr.getPaidBy(),
                    "railRef", pushRes.railRef(),
                    "newBalance", newBal.getAmount()
            ));
        }

        pr.markPaid(req.payerId(), req.bankAccountId(), Instant.now());
        repo.save(pr);
        return ResponseEntity.ok(paymentToMap(pr));
    }

    // 6. Validate Token Inspection
    public record ValidateTokenDto(String token) {}

    @PostMapping("/api/v1/payments/validate-token")
    public ResponseEntity<?> validateToken(@RequestBody ValidateTokenDto req) {
        if (req.token() == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "token is required"));
        }
        var result = asymmetricQR.verifyToken(req.token(), Instant.now());
        if (result instanceof AsymmetricQRTokenService.ValidationResult.Success s) {
            return ResponseEntity.ok(Map.of("valid", true, "payload", s.payload()));
        } else {
            var f = (AsymmetricQRTokenService.ValidationResult.Failure) result;
            return ResponseEntity.badRequest().body(Map.of("valid", false, "reason", f.reason()));
        }
    }

    private Map<String, Object> paymentToMap(PaymentRequest pr) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("paymentId", pr.getPaymentId());
        map.put("merchantId", pr.getMerchantId());
        map.put("destinationAccountId", pr.getDestinationAccountId());
        map.put("status", pr.getStatus().name());
        map.put("total", pr.getTotal().getAmount());
        map.put("lines", pr.getLines());
        if (pr.getQr() != null) {
            map.put("qr", Map.of("token", pr.getQr().token(), "expiresAt", pr.getQr().expiresAt().toString()));
        }
        if (pr.getPaidBy() != null) {
            map.put("paidBy", pr.getPaidBy());
        }
        if (pr.getAssignedTo() != null) {
            map.put("assignedTo", pr.getAssignedTo());
        }
        return map;
    }

    private static class DefaultMockWalletClient implements IWalletPaymentClient {
        @Override
        public Money getPayerBalance(String userId) {
            return Money.of(10000);
        }

        @Override
        public PushResult paymentPush(String payerWalletRef, String merchantSettlementAccountId, Money amount, String paymentRef) {
            return PushResult.success("ETH-" + UUID.randomUUID().toString().substring(0, 8));
        }

        @Override
        public Money debitPayerWallet(String userId, String paymentId, Money amount) {
            return Money.of(10000).minus(amount);
        }
    }
}
