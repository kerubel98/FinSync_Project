package com.finsync.ledger.infrastructure;

import com.finsync.common.domain.Money;
import com.finsync.ledger.domain.Journal;
import com.finsync.ledger.domain.JournalEntry;
import com.finsync.ledger.domain.PostingLine;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
@ConditionalOnProperty(name = "finsync.ledger.storage", havingValue = "postgres")
public class PostgresJournalRepository implements JournalRepository {

    private final JdbcTemplate jdbc;

    public PostgresJournalRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    @Transactional
    public Journal getOrCreateJournal(String ownerId, String ownerType) {
        List<String> existing = jdbc.query(
                "SELECT journal_id::text FROM journals WHERE owner_id = ? AND owner_type = ?",
                (rs, rowNum) -> rs.getString("journal_id"),
                ownerId, ownerType
        );
        if (!existing.isEmpty()) {
            return findById(existing.get(0)).orElseThrow();
        }
        String newId = UUID.randomUUID().toString();
        jdbc.update(
                "INSERT INTO journals (journal_id, owner_id, owner_type) VALUES (?::uuid, ?, ?)",
                newId, ownerId, ownerType
        );
        return new Journal(newId, ownerId, ownerType);
    }

    @Override
    public Optional<Journal> findById(String journalId) {
        List<Journal> rows = jdbc.query(
                "SELECT journal_id::text, owner_id, owner_type FROM journals WHERE journal_id::text = ?",
                (rs, rowNum) -> new Journal(rs.getString("journal_id"), rs.getString("owner_id"), rs.getString("owner_type")),
                journalId
        );
        if (rows.isEmpty()) {
            return Optional.empty();
        }
        Journal journal = rows.get(0);
        // Hydrate net balances from posting_lines
        jdbc.query(
                "SELECT pl.account, COALESCE(SUM(pl.debit), 0) - COALESCE(SUM(pl.credit), 0) AS net " +
                        "FROM posting_lines pl " +
                        "JOIN journal_entries je ON je.entry_id = pl.entry_id " +
                        "WHERE je.journal_id::text = ? GROUP BY pl.account",
                rs -> {
                    BigDecimal net = rs.getBigDecimal("net");
                    if (net != null && net.compareTo(BigDecimal.ZERO) != 0) {
                        journal.hydrateBalance(rs.getString("account"), Money.of(net));
                    }
                },
                journalId
        );
        return Optional.of(journal);
    }

    @Override
    @Transactional
    public void saveEntry(JournalEntry entry) {
        jdbc.update(
                "INSERT INTO journal_entries (entry_id, journal_id, ref, created_at) VALUES (?::uuid, ?::uuid, ?, NOW())",
                entry.getEntryId(), entry.getJournalId(), entry.getRef()
        );
        for (PostingLine line : entry.getLines()) {
            jdbc.update(
                    "INSERT INTO posting_lines (line_id, entry_id, account, debit, credit) VALUES (?::uuid, ?::uuid, ?, ?, ?)",
                    UUID.randomUUID().toString(),
                    entry.getEntryId(),
                    line.getAccount(),
                    line.getDebit().isPositive() ? line.getDebit().getAmount() : null,
                    line.getCredit().isPositive() ? line.getCredit().getAmount() : null
            );
        }
    }

    @Override
    public boolean hasProcessedIdempotencyKey(String idempotencyKey) {
        if (idempotencyKey == null) return false;
        Integer count = jdbc.queryForObject(
                "SELECT COUNT(*) FROM outbox_events WHERE event_type = 'LEDGER_IDEMPOTENCY' AND aggregate_id::text = ?",
                Integer.class,
                idempotencyKey
        );
        return count != null && count > 0;
    }

    @Override
    @Transactional
    public void recordIdempotencyKey(String idempotencyKey, String entryId) {
        if (idempotencyKey == null) return;
        jdbc.update(
                "INSERT INTO outbox_events (aggregate_type, aggregate_id, event_type, payload) VALUES ('LEDGER', ?, 'LEDGER_IDEMPOTENCY', ?::jsonb)",
                idempotencyKey, "{\"entryId\":\"" + entryId + "\"}"
        );
    }
}
