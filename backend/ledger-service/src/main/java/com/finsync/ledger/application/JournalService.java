package com.finsync.ledger.application;

import com.finsync.common.domain.Money;
import com.finsync.common.exception.InvariantViolationException;
import com.finsync.ledger.domain.Journal;
import com.finsync.ledger.domain.JournalEntry;
import com.finsync.ledger.domain.PostingLine;
import com.finsync.ledger.infrastructure.JournalRepository;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;

@Service
public class JournalService {

    private final JournalRepository repository;

    public JournalService(JournalRepository repository) {
        this.repository = repository;
    }

    public Journal getOrCreateJournal(String ownerId, String ownerType) {
        return repository.getOrCreateJournal(ownerId, ownerType);
    }

    public synchronized JournalEntry postEntry(String journalId, String ref, List<PostingLine> lines, String idempotencyKey) {
        if (idempotencyKey != null && repository.hasProcessedIdempotencyKey(idempotencyKey)) {
            // Idempotent: return existing entry without duplicating lines
            return repository.findById(journalId)
                    .flatMap(j -> j.getEntries().stream().filter(e -> e.getRef().equals(ref)).findFirst())
                    .orElseThrow(() -> new InvariantViolationException("Idempotency key recorded but entry not found"));
        }

        final Journal journal = repository.findById(journalId)
                .orElseThrow(() -> new InvariantViolationException("Journal not found: " + journalId));

        final JournalEntry entry = new JournalEntry(journal.getJournalId(), ref, lines);
        repository.saveEntry(entry);
        if (idempotencyKey != null) {
            repository.recordIdempotencyKey(idempotencyKey, entry.getEntryId());
        }
        return entry;
    }

    public synchronized List<JournalEntry> postAtomicBatch(List<BatchEntryRequest> batch) {
        // Pre-validate all target journals and double-entry constraints before any mutation
        record ValidatedItem(JournalEntry entry, String idempotencyKey) {}
        final List<ValidatedItem> validatedItems = new ArrayList<>();

        for (BatchEntryRequest req : batch) {
            if (req.idempotencyKey() != null && repository.hasProcessedIdempotencyKey(req.idempotencyKey())) {
                continue; // Skip already-processed idempotent item
            }
            if (repository.findById(req.journalId()).isEmpty()) {
                throw new InvariantViolationException("Journal not found: " + req.journalId());
            }
            validatedItems.add(new ValidatedItem(
                    new JournalEntry(req.journalId(), req.ref(), req.lines()),
                    req.idempotencyKey()
            ));
        }

        final List<JournalEntry> committed = new ArrayList<>();
        for (ValidatedItem item : validatedItems) {
            repository.saveEntry(item.entry());
            if (item.idempotencyKey() != null) {
                repository.recordIdempotencyKey(item.idempotencyKey(), item.entry().getEntryId());
            }
            committed.add(item.entry());
        }
        return committed;
    }

    public Money getBalance(String journalId, String account) {
        return repository.findById(journalId)
                .map(j -> j.getBalance(account))
                .orElse(Money.ZERO);
    }

    public boolean closeCashier(String cashierJournalId) {
        final Money receivable = getBalance(cashierJournalId, "RECEIVABLE");
        final Money sales = getBalance(cashierJournalId, "SALES");
        // Books reconcile when receivable nets to zero against settlement
        return receivable.isZero();
    }

    public record BatchEntryRequest(String journalId, String ref, List<PostingLine> lines, String idempotencyKey) {}
}
