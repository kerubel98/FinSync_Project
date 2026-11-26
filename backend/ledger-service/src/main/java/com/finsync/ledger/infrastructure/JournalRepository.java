package com.finsync.ledger.infrastructure;

import com.finsync.ledger.domain.Journal;
import com.finsync.ledger.domain.JournalEntry;

import java.util.Optional;

public interface JournalRepository {
    Journal getOrCreateJournal(String ownerId, String ownerType);
    Optional<Journal> findById(String journalId);
    void saveEntry(JournalEntry entry);
    boolean hasProcessedIdempotencyKey(String idempotencyKey);
    void recordIdempotencyKey(String idempotencyKey, String entryId);
}
