package com.finsync.ledger.web;

import com.finsync.common.domain.Money;
import com.finsync.common.exception.InvariantViolationException;
import com.finsync.ledger.application.JournalService;
import com.finsync.ledger.domain.Journal;
import com.finsync.ledger.domain.JournalEntry;
import com.finsync.ledger.domain.PostingLine;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping
public class LedgerController {

    private final JournalService journalService;

    public LedgerController(JournalService journalService) {
        this.journalService = journalService;
    }

    @GetMapping("/health")
    public ResponseEntity<Map<String, Object>> health() {
        return ResponseEntity.ok(Map.of(
                "status", "UP",
                "service", "ledger-service-java",
                "mode", "ENTERPRISE_HEXAGONAL",
                "precision", "BigDecimal(SCALE=2, HALF_UP)"
        ));
    }

    @PostMapping("/api/v1/ledger/journals")
    public ResponseEntity<Map<String, Object>> getOrCreateJournal(@RequestBody Map<String, String> body) {
        final String ownerId = body.get("ownerId");
        final String ownerType = body.get("ownerType");
        final Journal journal = journalService.getOrCreateJournal(ownerId, ownerType);
        return ResponseEntity.ok(Map.of(
                "journalId", journal.getJournalId(),
                "ownerId", journal.getOwnerId(),
                "ownerType", journal.getOwnerType()
        ));
    }

    @PostMapping("/api/v1/ledger/postings")
    public ResponseEntity<Map<String, Object>> postPosting(@RequestBody PostingRequest request) {
        final JournalEntry entry = journalService.postEntry(
                request.journalId(),
                request.ref(),
                request.lines(),
                request.idempotencyKey()
        );
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of(
                "success", true,
                "entryId", entry.getEntryId(),
                "journalId", entry.getJournalId(),
                "ref", entry.getRef()
        ));
    }

    @GetMapping("/api/v1/ledger/journals/{id}/balances/{account}")
    public ResponseEntity<Map<String, Object>> getBalance(
            @PathVariable("id") String journalId,
            @PathVariable("account") String account) {
        final Money balance = journalService.getBalance(journalId, account);
        return ResponseEntity.ok(Map.of(
                "journalId", journalId,
                "account", account.toUpperCase(),
                "balance", balance.getAmount()
        ));
    }

    @PostMapping("/api/v1/ledger/close")
    public ResponseEntity<Map<String, Object>> closeTill(@RequestBody Map<String, String> body) {
        final String cashierJournalId = body.get("cashierJournalId");
        final boolean isBalanced = journalService.closeCashier(cashierJournalId);
        return ResponseEntity.ok(Map.of(
                "cashierJournalId", cashierJournalId,
                "closed", true,
                "balanced", isBalanced,
                "status", isBalanced ? "BALANCED" : "DISCREPANCY"
        ));
    }

    @ExceptionHandler(InvariantViolationException.class)
    public ResponseEntity<Map<String, String>> handleInvariantViolation(InvariantViolationException ex) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("error", ex.getMessage()));
    }

    public record PostingRequest(String journalId, String ref, List<PostingLine> lines, String idempotencyKey) {}
}
