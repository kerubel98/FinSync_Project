package com.finsync.balance.infra;

import com.finsync.balance.domain.BalanceSplit;
import com.finsync.balance.domain.IBalanceRail;
import com.finsync.balance.domain.LockOutcome;
import com.finsync.balance.domain.SettleOutcome;
import com.finsync.common.domain.Money;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * InMemoryBalanceRail: models the commercial bank lock operations in sandbox/dev mode.
 */
@Component
public class InMemoryBalanceRail implements IBalanceRail {

    private final Map<String, BankLockRecord> locks = new ConcurrentHashMap<>();
    private boolean simulatedSettleFailure = false;

    public void setSimulatedSettleFailure(boolean fail) {
        this.simulatedSettleFailure = fail;
    }

    @Override
    public LockOutcome lockFunds(String fromAccountRef, Money amount, Instant expiresAt, String reference) {
        if (amount == null || amount.compareTo(Money.ZERO) <= 0) {
            return LockOutcome.failed("Amount must be positive");
        }
        String lockId = "lock-" + UUID.randomUUID();
        locks.put(lockId, new BankLockRecord(lockId, fromAccountRef, amount, expiresAt));
        return LockOutcome.locked(lockId);
    }

    @Override
    public SettleOutcome settleFromLock(String lockId, List<BalanceSplit> splits) {
        if (simulatedSettleFailure) {
            return SettleOutcome.failure("Bank settlement network timeout", false);
        }
        BankLockRecord rec = locks.get(lockId);
        if (rec == null) {
            return SettleOutcome.failure("Bank lock not found: " + lockId, false);
        }
        Money need = splits.stream().map(BalanceSplit::amount).reduce(Money.ZERO, Money::plus);
        if (need.compareTo(rec.remaining) > 0) {
            return SettleOutcome.failure("Settlement amount exceeds remaining bank lock balance", false);
        }
        rec.remaining = rec.remaining.minus(need);
        return SettleOutcome.success();
    }

    @Override
    public Money releaseRemainder(String lockId) {
        BankLockRecord rec = locks.get(lockId);
        if (rec == null) return Money.ZERO;
        Money rem = rec.remaining;
        rec.remaining = Money.ZERO;
        return rem;
    }

    @Override
    public Money lockRemaining(String lockId) {
        BankLockRecord rec = locks.get(lockId);
        return rec != null ? rec.remaining : Money.ZERO;
    }

    private static class BankLockRecord {
        final String lockId;
        final String accountRef;
        Money remaining;
        final Instant expiresAt;

        BankLockRecord(String lockId, String accountRef, Money amount, Instant expiresAt) {
            this.lockId = lockId;
            this.accountRef = accountRef;
            this.remaining = amount;
            this.expiresAt = expiresAt;
        }
    }
}
