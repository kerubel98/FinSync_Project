package com.finsync.ledger.domain;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.finsync.common.domain.Money;
import com.finsync.common.exception.InvariantViolationException;

import java.util.Objects;

public final class PostingLine {

    private final String account;
    private final Money debit;
    private final Money credit;

    @JsonCreator
    public PostingLine(
            @JsonProperty("account") String account,
            @JsonProperty("debit") Money debit,
            @JsonProperty("credit") Money credit) {
        this.account = Objects.requireNonNull(account, "Account is required").trim().toUpperCase();
        this.debit = debit != null ? debit : Money.ZERO;
        this.credit = credit != null ? credit : Money.ZERO;

        if (this.debit.isNegative() || this.credit.isNegative()) {
            throw new InvariantViolationException("Negative posting line amounts are strictly prohibited");
        }
        if (this.debit.isPositive() && this.credit.isPositive()) {
            throw new InvariantViolationException("A single posting line cannot contain both debit and credit amounts");
        }
        if (this.debit.isZero() && this.credit.isZero()) {
            throw new InvariantViolationException("Posting line must have a non-zero debit or credit amount");
        }
    }

    public static PostingLine debit(String account, Money amount) {
        return new PostingLine(account, amount, Money.ZERO);
    }

    public static PostingLine credit(String account, Money amount) {
        return new PostingLine(account, Money.ZERO, amount);
    }

    public String getAccount() {
        return account;
    }

    public Money getDebit() {
        return debit;
    }

    public Money getCredit() {
        return credit;
    }

    public Money getNetImpact() {
        return debit.minus(credit);
    }

    @Override
    public String toString() {
        return String.format("%s [Dr: %s, Cr: %s]", account, debit, credit);
    }
}
