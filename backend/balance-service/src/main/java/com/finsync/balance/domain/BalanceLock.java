package com.finsync.balance.domain;

import com.finsync.common.domain.Money;
import java.util.Objects;

/**
 * BalanceLock: represents a locked amount held in customer's commercial bank.
 * Part of INV-1 National Custody Rule.
 */
public class BalanceLock {
    private final String lockId;
    private final String bankAccountId;
    private Money remaining;

    public BalanceLock(String lockId, String bankAccountId, Money remaining) {
        this.lockId = Objects.requireNonNull(lockId, "lockId must not be null");
        this.bankAccountId = Objects.requireNonNull(bankAccountId, "bankAccountId must not be null");
        this.remaining = Objects.requireNonNull(remaining, "remaining must not be null");
    }

    public String getLockId() {
        return lockId;
    }

    public String getBankAccountId() {
        return bankAccountId;
    }

    public Money getRemaining() {
        return remaining;
    }

    public void setRemaining(Money remaining) {
        this.remaining = Objects.requireNonNull(remaining, "remaining must not be null");
    }
}
