package com.finsync.ledger.infrastructure;

import com.finsync.ledger.domain.Journal;
import com.finsync.ledger.domain.JournalEntry;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Repository;

import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

@Repository
@ConditionalOnProperty(name = "finsync.ledger.storage", havingValue = "memory", matchIfMissing = true)
public class InMemoryJournalRepository implements JournalRepository {

    private final Map<String, Journal> journalsById = new ConcurrentHashMap<>();
    private final Map<String, String> journalIdByOwner = new ConcurrentHashMap<>();
    private final Map<String, String> processedIdempotencyKeys = new ConcurrentHashMap<>();

    @Override
    public Journal getOrCreateJournal(String ownerId, String ownerType) {
        final String existingId = journalIdByOwner.get(ownerId);
        if (existingId != null) {
            return journalsById.get(existingId);
        }
        final String newId = UUID.randomUUID().toString();
        final Journal journal = new Journal(newId, ownerId, ownerType);
        journalsById.put(newId, journal);
        journalIdByOwner.put(ownerId, newId);
        return journal;
    }

    @Override
    public Optional<Journal> findById(String journalId) {
        return Optional.ofNullable(journalsById.get(journalId));
    }

    @Override
    public void saveEntry(JournalEntry entry) {
        final Journal journal = journalsById.get(entry.getJournalId());
        if (journal != null) {
            journal.applyEntry(entry);
        }
    }

    @Override
    public boolean hasProcessedIdempotencyKey(String idempotencyKey) {
        return idempotencyKey != null && processedIdempotencyKeys.containsKey(idempotencyKey);
    }

    @Override
    public void recordIdempotencyKey(String idempotencyKey, String entryId) {
        if (idempotencyKey != null) {
            processedIdempotencyKeys.put(idempotencyKey, entryId);
        }
    }
}
