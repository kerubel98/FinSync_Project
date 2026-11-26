package com.finsync.merchant.domain;

import com.finsync.common.domain.Money;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class TillSessionTest {

    @Test
    @DisplayName("Till session lifecycle with cash sales, QR sales, cash drops, and balanced close")
    void testTillSessionBalancedClose() {
        TillSession session = new TillSession("merch-1", "cashier-1", "reg-A", Money.of(100));
        assertThat(session.getStatus()).isEqualTo(TillSessionStatus.OPEN);
        assertThat(session.getExpectedCash()).isEqualTo(Money.of(100));

        // Record cash sale: +50
        session.recordCashSale(Money.of(50), "RCPT-001");
        assertThat(session.getCashSales()).isEqualTo(Money.of(50));
        assertThat(session.getExpectedCash()).isEqualTo(Money.of(150));

        // Record QR sale: +200 (does not affect expected physical cash in drawer)
        session.recordQRSale(Money.of(200), "PAY-QR-999");
        assertThat(session.getQrSales()).isEqualTo(Money.of(200));
        assertThat(session.getTotalSales()).isEqualTo(Money.of(250));
        assertThat(session.getExpectedCash()).isEqualTo(Money.of(150));

        // Record Cash Drop to safe: -100
        session.recordCashDrop(Money.of(100), "Midday safe transfer");
        assertThat(session.getCashDrops()).isEqualTo(Money.of(100));
        assertThat(session.getExpectedCash()).isEqualTo(Money.of(50));

        // Close with counted cash matching expected: 50 -> BALANCED
        TillCloseReport report = session.close(Money.of(50), "Shift ended smoothly");
        assertThat(report.status()).isEqualTo(TillSessionStatus.BALANCED);
        assertThat(report.cashVariance()).isEqualTo(Money.ZERO);
        assertThat(session.getStatus()).isEqualTo(TillSessionStatus.BALANCED);

        // Cannot add transaction to closed till
        assertThatThrownBy(() -> session.recordCashSale(Money.of(10), "LATE"))
                .isInstanceOf(IllegalStateException.class);
    }

    @Test
    @DisplayName("Till session close with discrepancy (overage or shortage)")
    void testTillSessionDiscrepancy() {
        TillSession session = new TillSession("merch-1", "cashier-1", "reg-B", Money.of(200));
        session.recordCashSale(Money.of(80), "RCPT-002");
        assertThat(session.getExpectedCash()).isEqualTo(Money.of(280));

        // Shortage: counted 260 instead of 280
        TillCloseReport report = session.close(Money.of(260), "Short 20 birr");
        assertThat(report.status()).isEqualTo(TillSessionStatus.DISCREPANCY);
        assertThat(report.cashVariance()).isEqualTo(Money.of(-20));
        assertThat(session.getStatus()).isEqualTo(TillSessionStatus.DISCREPANCY);
    }

    @Test
    @DisplayName("Cash drop exceeding expected cash is rejected")
    void testCashDropExceedingExpectedRejected() {
        TillSession session = new TillSession("merch-1", "cashier-1", "reg-C", Money.of(50));

        assertThatThrownBy(() -> session.recordCashDrop(Money.of(60), "Too much drop"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Cash drop cannot exceed current expected cash");
    }
}
