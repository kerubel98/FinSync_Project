package com.finsync.delivery.domain;

import com.finsync.common.domain.Money;
import java.time.Instant;

/**
 * FundLock: Represents a hold at the payer's bank (INV-1 National Custody).
 */
public class FundLock {
    private final String lockId;
    private final String payerId;
    private final String accountRef;
    private final Money amount;
    private final Instant expiresAt;
    private LockStatus status;

    public FundLock(String lockId, String payerId, String accountRef, Money amount, Instant expiresAt, LockStatus status) {
        this.lockId = lockId;
        this.payerId = payerId;
        this.accountRef = accountRef;
        this.amount = amount;
        this.expiresAt = expiresAt;
        this.status = status != null ? status : LockStatus.LOCKED;
    }

    public FundLock(String lockId, String payerId, String accountRef, Money amount, Instant expiresAt) {
        this(lockId, payerId, accountRef, amount, expiresAt, LockStatus.LOCKED);
    }

    public String getLockId() { return lockId; }
    public String getPayerId() { return payerId; }
    public String getAccountRef() { return accountRef; }
    public Money getAmount() { return amount; }
    public Instant getExpiresAt() { return expiresAt; }
    public LockStatus getStatus() { return status; }
    public void setStatus(LockStatus status) { this.status = status; }
}
