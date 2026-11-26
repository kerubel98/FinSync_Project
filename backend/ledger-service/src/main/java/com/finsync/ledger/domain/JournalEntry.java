package com.finsync.ledger.domain;

import com.finsync.common.domain.Money;
import com.finsync.common.exception.DoubleEntryMismatchException;
import com.finsync.common.exception.InvariantViolationException;

import java.time.Instant;
import java.util.Collections;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * JournalEntry Domain Entity.
 * Strictly enforces Invariant 6 (Double-Entry Balance Constraint):
 * sum(Debits) == sum(Credits) > 0.
 */
public final class JournalEntry {

    private final String entryId;
    private final String journalId;
    private final String ref;
    private final List<PostingLine> lines;
    private final Instant createdAt;

    public JournalEntry(String journalId, String ref, List<PostingLine> lines) {
        this(UUID.randomUUID().toString(), journalId, ref, lines, Instant.now());
    }

    public JournalEntry(String entryId, String journalId, String ref, List<PostingLine> lines, Instant createdAt) {
        this.entryId = Objects.requireNonNull(entryId, "entryId required");
        this.journalId = Objects.requireNonNull(journalId, "journalId required");
        this.ref = Objects.requireNonNull(ref, "ref required");
        this.createdAt = Objects.requireNonNull(createdAt, "createdAt required");

        if (lines == null || lines.size() < 2) {
            throw new InvariantViolationException("Double-entry journal entries must contain at least 2 posting lines");
        }
        this.lines = Collections.unmodifiableList(lines);

        // Strict Invariant 6 Balance Check
        Money totalDebits = Money.ZERO;
        Money totalCredits = Money.ZERO;

        for (PostingLine line : lines) {
            totalDebits = totalDebits.plus(line.getDebit());
            totalCredits = totalCredits.plus(line.getCredit());
        }

        if (!totalDebits.equals(totalCredits) || totalDebits.isZero()) {
            throw new DoubleEntryMismatchException(totalDebits, totalCredits);
        }
    }

    public String getEntryId() {
        return entryId;
    }

    public String getJournalId() {
        return journalId;
    }

    public String getRef() {
        return ref;
    }

    public List<PostingLine> getLines() {
        return lines;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
