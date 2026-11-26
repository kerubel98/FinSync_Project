package com.finsync.merchant.domain;

import com.finsync.common.domain.Money;

import java.time.Instant;
import java.util.*;

/**
 * Till Session State Machine & Shift Reconciliation.
 * Enforces AUD-PLAT-020 by managing opening float, sales, drops, expected cash, and variance strictly via Money.
 */
public class TillSession {

    private final String sessionId;
    private final String merchantId;
    private final String cashierId;
    private final String registerId;
    private final Money openingFloat;
    private final Instant openedAt;

    private TillSessionStatus status;
    private Instant closedAt;
    private final List<TillTransaction> transactions;

    private Money cashSales;
    private Money qrSales;
    private Money cashDrops;
    private Money countedCash;
    private Money cashVariance;
    private String closingNotes;

    public TillSession(String merchantId, String cashierId, String registerId, Money openingFloat, String sessionId, Instant openedAt) {
        this.merchantId = Objects.requireNonNull(merchantId, "merchantId must not be null");
        this.cashierId = Objects.requireNonNull(cashierId, "cashierId must not be null");
        this.registerId = Objects.requireNonNull(registerId, "registerId must not be null");
        this.openingFloat = Objects.requireNonNull(openingFloat, "openingFloat must not be null");
        if (openingFloat.isNegative()) {
            throw new IllegalArgumentException("Opening float cannot be negative");
        }
        this.sessionId = sessionId != null ? sessionId : UUID.randomUUID().toString();
        this.openedAt = openedAt != null ? openedAt : Instant.now();
        this.status = TillSessionStatus.OPEN;
        this.transactions = new ArrayList<>();
        this.cashSales = Money.ZERO;
        this.qrSales = Money.ZERO;
        this.cashDrops = Money.ZERO;
    }

    public TillSession(String merchantId, String cashierId, String registerId, Money openingFloat) {
        this(merchantId, cashierId, registerId, openingFloat, UUID.randomUUID().toString(), Instant.now());
    }

    public String getSessionId() {
        return sessionId;
    }

    public String getMerchantId() {
        return merchantId;
    }

    public String getCashierId() {
        return cashierId;
    }

    public String getRegisterId() {
        return registerId;
    }

    public Money getOpeningFloat() {
        return openingFloat;
    }

    public Instant getOpenedAt() {
        return openedAt;
    }

    public TillSessionStatus getStatus() {
        return status;
    }

    public void setStatus(TillSessionStatus status) {
        this.status = status;
    }

    public Instant getClosedAt() {
        return closedAt;
    }

    public void setClosedAt(Instant closedAt) {
        this.closedAt = closedAt;
    }

    public List<TillTransaction> getTransactions() {
        return Collections.unmodifiableList(transactions);
    }

    public Money getCashSales() {
        return cashSales;
    }

    public void setCashSales(Money cashSales) {
        this.cashSales = cashSales;
    }

    public Money getQrSales() {
        return qrSales;
    }

    public void setQrSales(Money qrSales) {
        this.qrSales = qrSales;
    }

    public Money getCashDrops() {
        return cashDrops;
    }

    public void setCashDrops(Money cashDrops) {
        this.cashDrops = cashDrops;
    }

    public Money getCountedCash() {
        return countedCash;
    }

    public void setCountedCash(Money countedCash) {
        this.countedCash = countedCash;
    }

    public Money getCashVariance() {
        return cashVariance;
    }

    public void setCashVariance(Money cashVariance) {
        this.cashVariance = cashVariance;
    }

    public String getClosingNotes() {
        return closingNotes;
    }

    public void setClosingNotes(String closingNotes) {
        this.closingNotes = closingNotes;
    }

    public Money getExpectedCash() {
        return openingFloat.plus(cashSales).minus(cashDrops);
    }

    public Money getTotalSales() {
        return cashSales.plus(qrSales);
    }

    public TillTransaction recordCashSale(Money amount, String reference) {
        if (status != TillSessionStatus.OPEN) {
            throw new IllegalStateException("Cannot record transaction in " + status + " till session");
        }
        if (!amount.isPositive()) {
            throw new IllegalArgumentException("Sale amount must be greater than zero");
        }
        TillTransaction tx = new TillTransaction(TillTransactionType.CASH_SALE, amount, reference != null ? reference : "CASH-RECEIPT");
        this.transactions.add(tx);
        this.cashSales = this.cashSales.plus(amount);
        return tx;
    }

    public TillTransaction recordQRSale(Money amount, String paymentId) {
        if (status != TillSessionStatus.OPEN) {
            throw new IllegalStateException("Cannot record transaction in " + status + " till session");
        }
        if (!amount.isPositive()) {
            throw new IllegalArgumentException("Sale amount must be greater than zero");
        }
        TillTransaction tx = new TillTransaction(TillTransactionType.QR_SALE, amount, paymentId);
        this.transactions.add(tx);
        this.qrSales = this.qrSales.plus(amount);
        return tx;
    }

    public TillTransaction recordCashDrop(Money amount, String reason) {
        if (status != TillSessionStatus.OPEN) {
            throw new IllegalStateException("Cannot record cash drop in " + status + " till session");
        }
        if (!amount.isPositive()) {
            throw new IllegalArgumentException("Cash drop amount must be greater than zero");
        }
        if (amount.compareTo(getExpectedCash()) > 0) {
            throw new IllegalArgumentException("Cash drop cannot exceed current expected cash");
        }
        TillTransaction tx = new TillTransaction(TillTransactionType.CASH_DROP, amount, reason != null ? reason : "Safe drop");
        this.transactions.add(tx);
        this.cashDrops = this.cashDrops.plus(amount);
        return tx;
    }

    public TillCloseReport close(Money countedCash, String notes) {
        if (status != TillSessionStatus.OPEN) {
            throw new IllegalStateException("Till session is already " + status);
        }
        if (countedCash.isNegative()) {
            throw new IllegalArgumentException("Counted cash cannot be negative");
        }

        this.closedAt = Instant.now();
        this.countedCash = countedCash;
        this.closingNotes = notes;
        Money expected = getExpectedCash();
        this.cashVariance = countedCash.minus(expected);

        if (this.cashVariance.isZero()) {
            this.status = TillSessionStatus.BALANCED;
        } else {
            this.status = TillSessionStatus.DISCREPANCY;
        }

        return new TillCloseReport(
                sessionId,
                merchantId,
                cashierId,
                registerId,
                openingFloat,
                cashSales,
                qrSales,
                cashDrops,
                expected,
                countedCash,
                cashVariance,
                status,
                openedAt,
                closedAt,
                closingNotes
        );
    }
}
