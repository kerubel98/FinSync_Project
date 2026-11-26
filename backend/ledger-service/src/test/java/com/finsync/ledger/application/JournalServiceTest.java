package com.finsync.ledger.application;

import com.finsync.common.domain.Money;
import com.finsync.common.exception.InvariantViolationException;
import com.finsync.ledger.domain.Journal;
import com.finsync.ledger.domain.JournalEntry;
import com.finsync.ledger.domain.PostingLine;
import com.finsync.ledger.infrastructure.InMemoryJournalRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class JournalServiceTest {

    private JournalService service;

    @BeforeEach
    void setUp() {
        service = new JournalService(new InMemoryJournalRepository());
    }

    @Test
    void postEntryAppliesBalanceExactlyOnce_AudJava001() {
        Journal journal = service.getOrCreateJournal("merch-1", "MERCHANT");
        service.postEntry(
                journal.getJournalId(),
                "pay-100",
                List.of(
                        PostingLine.debit("RECEIVABLE", Money.of("250.00")),
                        PostingLine.credit("SALES", Money.of("250.00"))
                ),
                "idem-100"
        );

        // AUD-JAVA-001: Must be 250.00, never doubled to 500.00
        assertThat(service.getBalance(journal.getJournalId(), "RECEIVABLE")).isEqualTo(Money.of("250.00"));
        assertThat(service.getBalance(journal.getJournalId(), "SALES")).isEqualTo(Money.of("-250.00"));
    }

    @Test
    void postAtomicBatchRecordsIdempotencyAndRollsBackOnMissingJournal_AudJava002() {
        Journal j1 = service.getOrCreateJournal("cashier-1", "CASHIER");

        // 1. Batch with invalid 2nd journal must NOT mutate j1
        assertThatThrownBy(() -> service.postAtomicBatch(List.of(
                new JournalService.BatchEntryRequest(
                        j1.getJournalId(),
                        "batch-fail",
                        List.of(
                                PostingLine.debit("RECEIVABLE", Money.of("100.00")),
                                PostingLine.credit("SALES", Money.of("100.00"))
                        ),
                        "batch-key-fail"
                ),
                new JournalService.BatchEntryRequest(
                        "nonexistent-journal",
                        "batch-fail",
                        List.of(
                                PostingLine.debit("BANK", Money.of("100.00")),
                                PostingLine.credit("RECEIVABLE", Money.of("100.00"))
                        ),
                        "batch-key-fail-2"
                )
        ))).isInstanceOf(InvariantViolationException.class);

        assertThat(service.getBalance(j1.getJournalId(), "RECEIVABLE")).isEqualTo(Money.ZERO);

        // 2. Valid batch with idempotencyKey must not duplicate on replay
        List<JournalEntry> first = service.postAtomicBatch(List.of(
                new JournalService.BatchEntryRequest(
                        j1.getJournalId(),
                        "batch-ok",
                        List.of(
                                PostingLine.debit("RECEIVABLE", Money.of("150.00")),
                                PostingLine.credit("SALES", Money.of("150.00"))
                        ),
                        "batch-key-ok"
                )
        ));
        assertThat(first).hasSize(1);
        assertThat(service.getBalance(j1.getJournalId(), "RECEIVABLE")).isEqualTo(Money.of("150.00"));

        List<JournalEntry> replay = service.postAtomicBatch(List.of(
                new JournalService.BatchEntryRequest(
                        j1.getJournalId(),
                        "batch-ok",
                        List.of(
                                PostingLine.debit("RECEIVABLE", Money.of("150.00")),
                                PostingLine.credit("SALES", Money.of("150.00"))
                        ),
                        "batch-key-ok"
                )
        ));
        assertThat(replay).isEmpty();
        assertThat(service.getBalance(j1.getJournalId(), "RECEIVABLE")).isEqualTo(Money.of("150.00"));
    }
}
