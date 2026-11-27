package com.finsync.balance.web;

import com.finsync.balance.domain.*;
import com.finsync.balance.service.BalanceService;
import com.finsync.common.domain.Money;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.*;

@RestController
@CrossOrigin
public class BalanceController {

    private final BalanceService balanceService;

    public BalanceController(BalanceService balanceService) {
        this.balanceService = balanceService;
    }

    @GetMapping("/health")
    public Map<String, String> health() {
        return Map.of("status", "UP");
    }

    @GetMapping("/api/v1/balance/accounts/{userId}")
    public ResponseEntity<?> getAccount(@PathVariable String userId) {
        BalanceAccount acct = balanceService.account(userId);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("userId", acct.getUserId());
        body.put("total", acct.getTotal());
        body.put("reserved", acct.getReserved());
        body.put("available", acct.getAvailable());
        body.put("needsAttention", acct.isNeedsAttention());
        body.put("locks", acct.getLocks());
        return ResponseEntity.ok(body);
    }

    public record TopUpRequest(String userId, String bankAccountId, String bankRef, BigDecimal amount) {}

    @PostMapping("/api/v1/balance/topup")
    public ResponseEntity<?> topUp(@RequestBody TopUpRequest req) {
        if (req.amount() == null || req.amount().compareTo(BigDecimal.ZERO) <= 0) {
            return ResponseEntity.badRequest().body(Map.of("error", "Amount must be positive"));
        }
        TopUp t = balanceService.topUp(req.userId(), req.bankAccountId(), req.bankRef(), Money.of(req.amount()));
        if (t.getStatus() == TopUp.Status.FAILED) {
            return ResponseEntity.status(HttpStatus.PAYMENT_REQUIRED).body(t);
        }
        return ResponseEntity.status(HttpStatus.CREATED).body(t);
    }

    public record SplitDto(String recipientAccountId, BigDecimal amount, String purpose) {}
    public record PayRequest(String userId, List<SplitDto> splits) {}

    @PostMapping("/api/v1/balance/pay")
    public ResponseEntity<?> pay(@RequestBody PayRequest req) {
        if (req.splits() == null || req.splits().isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "At least one split required"));
        }
        List<BalanceSplit> splits = req.splits().stream()
                .map(s -> new BalanceSplit(s.recipientAccountId(), Money.of(s.amount()), s.purpose()))
                .toList();
        SettleOutcome outcome = balanceService.payFromBalance(req.userId(), splits);
        if (!outcome.ok()) {
            return ResponseEntity.badRequest().body(outcome);
        }
        return ResponseEntity.ok(outcome);
    }

    public record ReserveRequest(String userId, String orderId, BigDecimal amount) {}

    @PostMapping("/api/v1/balance/reserve")
    public ResponseEntity<?> reserve(@RequestBody ReserveRequest req) {
        try {
            BalanceReserve r = balanceService.reserveForOrder(req.userId(), req.orderId(), Money.of(req.amount()));
            return ResponseEntity.status(HttpStatus.CREATED).body(r);
        } catch (IllegalArgumentException | IllegalStateException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    public record SettleReserveRequest(String userId, List<SplitDto> splits) {}

    @PostMapping("/api/v1/balance/reserves/{reserveId}/settle")
    public ResponseEntity<?> settleReserve(@PathVariable String reserveId, @RequestBody SettleReserveRequest req) {
        List<BalanceSplit> splits = req.splits().stream()
                .map(s -> new BalanceSplit(s.recipientAccountId(), Money.of(s.amount()), s.purpose()))
                .toList();
        SettleOutcome outcome = balanceService.payReserve(req.userId(), reserveId, splits);
        if (!outcome.ok()) {
            return ResponseEntity.badRequest().body(outcome);
        }
        return ResponseEntity.ok(outcome);
    }

    public record UserOnlyRequest(String userId) {}

    @PostMapping("/api/v1/balance/release-unused")
    public ResponseEntity<?> releaseUnused(@RequestBody UserOnlyRequest req) {
        Money released = balanceService.releaseUnused(req.userId());
        return ResponseEntity.ok(Map.of("releasedAmount", released));
    }

    @PostMapping("/api/v1/balance/reconcile")
    public ResponseEntity<?> reconcile(@RequestBody UserOnlyRequest req) {
        List<Mismatch> mismatches = balanceService.reconcile(req.userId());
        return ResponseEntity.ok(Map.of("mismatches", mismatches, "reconciled", mismatches.isEmpty()));
    }
}
