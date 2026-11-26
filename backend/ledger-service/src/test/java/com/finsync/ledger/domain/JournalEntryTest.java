package com.finsync.ledger.domain;

import com.finsync.common.domain.Money;
import com.finsync.common.exception.DoubleEntryMismatchException;
import com.finsync.common.exception.InvariantViolationException;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class JournalEntryTest {

    @Test
    void acceptsBalancedPostingLines() {
        JournalEntry entry = new JournalEntry(
                "j-01",
                "ref-100",
                List.of(
                        PostingLine.debit("RECEIVABLE", Money.of("350.00")),
                        PostingLine.credit("SALES", Money.of("350.00"))
                )
        );

        assertThat(entry.getLines()).hasSize(2);
        assertThat(entry.getRef()).isEqualTo("ref-100");
    }

    @Test
    void rejectsUnbalancedDebitsAndCredits() {
        assertThatThrownBy(() -> new JournalEntry(
                "j-01",
                "ref-err",
                List.of(
                        PostingLine.debit("RECEIVABLE", Money.of("500.00")),
                        PostingLine.credit("SALES", Money.of("300.00"))
                )
        )).isInstanceOf(DoubleEntryMismatchException.class);
    }

    @Test
    void rejectsSingleLinePosting() {
        assertThatThrownBy(() -> new JournalEntry(
                "j-01",
                "ref-single",
                List.of(PostingLine.debit("RECEIVABLE", Money.of("100.00")))
        )).isInstanceOf(InvariantViolationException.class);
    }

    @Test
    void verifiesJournalAppliesBalancesAccurately() {
        Journal journal = new Journal("j-02", "merch-01", "MERCHANT");

        // 1. Post sale: Dr RECEIVABLE 250, Cr SALES 250
        journal.applyEntry(new JournalEntry(
                "j-02",
                "sale-01",
                List.of(
                        PostingLine.debit("RECEIVABLE", Money.of("250.00")),
                        PostingLine.credit("SALES", Money.of("250.00"))
                )
        ));
        assertThat(journal.getBalance("RECEIVABLE")).isEqualTo(Money.of("250.00"));
        assertThat(journal.getBalance("SALES")).isEqualTo(Money.of("-250.00"));

        // 2. Post bank settlement: Dr BANK 250, Cr RECEIVABLE 250
        journal.applyEntry(new JournalEntry(
                "j-02",
                "settle-01",
                List.of(
                        PostingLine.debit("BANK", Money.of("250.00")),
                        PostingLine.credit("RECEIVABLE", Money.of("250.00"))
                )
        ));

        // RECEIVABLE nets to 0.00, BANK holds 250.00
        assertThat(journal.getBalance("RECEIVABLE")).isEqualTo(Money.of("0.00"));
        assertThat(journal.getBalance("BANK")).isEqualTo(Money.of("250.00"));
    }
}
