package com.finsync.balance.domain;

import com.finsync.common.domain.Money;
import java.util.UUID;

/**
 * TopUp (SRP): request to lock an amount at customer's commercial bank.
 */
public class TopUp {
    public enum Status { REQUESTED, LOCKED, FAILED }

    private final String topUpId = UUID.randomUUID().toString();
    private final String userId;
    private final String bankAccountId;
    private final Money amount;
    private Status status = Status.REQUESTED;
    private String lockId;
    private String failureReason;

    public TopUp(String userId, String bankAccountId, Money amount) {
        this.userId = userId;
        this.bankAccountId = bankAccountId;
        this.amount = amount;
    }

    public String getTopUpId() { return topUpId; }
    public String getUserId() { return userId; }
    public String getBankAccountId() { return bankAccountId; }
    public Money getAmount() { return amount; }
    public Status getStatus() { return status; }
    public void setStatus(Status status) { this.status = status; }
    public String getLockId() { return lockId; }
    public void setLockId(String lockId) { this.lockId = lockId; }
    public String getFailureReason() { return failureReason; }
    public void setFailureReason(String failureReason) { this.failureReason = failureReason; }
}
