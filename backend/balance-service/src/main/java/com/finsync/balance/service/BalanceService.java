package com.finsync.balance.service;

import com.finsync.balance.domain.*;
import com.finsync.common.domain.Money;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class BalanceService {
    private final IBalanceRail rail;
    private final int lockTtlDays;
    private final Map<String, BalanceAccount> accounts = new ConcurrentHashMap<>();

    @org.springframework.beans.factory.annotation.Autowired
    public BalanceService(IBalanceRail rail) {
        this(rail, 365);
    }

    public BalanceService(IBalanceRail rail, int lockTtlDays) {
        this.rail = Objects.requireNonNull(rail, "rail must not be null");
        this.lockTtlDays = lockTtlDays;
    }

    public BalanceAccount account(String userId) {
        return accounts.computeIfAbsent(userId, BalanceAccount::new);
    }

    public TopUp topUp(String userId, String bankAccountId, String bankRef, Money amount) {
        return topUp(userId, bankAccountId, bankRef, amount, Instant.now());
    }

    public TopUp topUp(String userId, String bankAccountId, String bankRef, Money amount, Instant now) {
        TopUp t = new TopUp(userId, bankAccountId, amount);
        Instant expiresAt = now.plus(lockTtlDays, ChronoUnit.DAYS);
        LockOutcome outcome = rail.lockFunds(bankRef, amount, expiresAt, t.getTopUpId());
        if (outcome.status() != LockOutcome.Status.LOCKED) {
            t.setStatus(TopUp.Status.FAILED);
            t.setFailureReason(outcome.reason());
            return t;
        }
        t.setStatus(TopUp.Status.LOCKED);
        t.setLockId(outcome.lockId());
        account(userId).addLock(outcome.lockId(), bankAccountId, amount);
        return t;
    }

    private SettleOutcome run(BalanceAccount acct, List<Allocation> allocs, List<BalanceSplit> splits) {
        Map<String, List<BalanceSplit>> perLock = MultiLockDistributor.distribute(allocs, splits);
        boolean anySettled = false;
        for (Map.Entry<String, List<BalanceSplit>> entry : perLock.entrySet()) {
            String lockId = entry.getKey();
            List<BalanceSplit> sp = entry.getValue();
            SettleOutcome outcome = rail.settleFromLock(lockId, sp);
            if (!outcome.ok()) {
                if (anySettled) {
                    acct.setNeedsAttention(true);
                }
                return SettleOutcome.failure(outcome.reason(), anySettled);
            }
            Money totalLockAmount = sp.stream().map(BalanceSplit::amount).reduce(Money.ZERO, Money::plus);
            acct.commit(List.of(new Allocation(lockId, totalLockAmount)));
            anySettled = true;
        }
        return SettleOutcome.success();
    }

    private Money total(List<BalanceSplit> splits) {
        return splits.stream().map(BalanceSplit::amount).reduce(Money.ZERO, Money::plus);
    }

    public SettleOutcome payFromBalance(String userId, List<BalanceSplit> splits) {
        BalanceAccount acct = account(userId);
        if (acct.isNeedsAttention()) {
            return SettleOutcome.failure("Account needs checking before it can be used", false);
        }
        Money amount = total(splits);
        if (amount.compareTo(Money.ZERO) <= 0) {
            return SettleOutcome.failure("Nothing to pay", false);
        }
        if (amount.compareTo(acct.getAvailable()) > 0) {
            return SettleOutcome.failure("Not enough available balance", false);
        }
        return run(acct, acct.plan(amount), splits);
    }

    public BalanceReserve reserveForOrder(String userId, String orderId, Money amount) {
        return account(userId).reserve(orderId, amount);
    }

    public void releaseReserve(String userId, String reserveId) {
        account(userId).releaseReserve(reserveId);
    }

    public SettleOutcome payReserve(String userId, String reserveId, List<BalanceSplit> splits) {
        BalanceAccount acct = account(userId);
        BalanceReserve r = acct.getReserve(reserveId);
        if (r.getStatus() != BalanceReserve.Status.HELD) {
            return SettleOutcome.failure("Reserve is " + r.getStatus(), false);
        }
        if (total(splits).compareTo(r.getAmount()) != 0) {
            return SettleOutcome.failure("Splits must add up to the reserve", false);
        }
        SettleOutcome res = run(acct, acct.plan(r.getAmount()), splits);
        if (res.ok()) {
            acct.markReservePaid(reserveId);
        }
        return res;
    }

    public Money releaseUnused(String userId) {
        BalanceAccount acct = account(userId);
        Money back = Money.ZERO;
        for (BalanceLock l : acct.releasableLocks()) {
            Money released = rail.releaseRemainder(l.getLockId());
            back = back.plus(released);
            acct.markLockReleased(l.getLockId());
        }
        return back;
    }

    public List<Mismatch> reconcile(String userId) {
        List<Mismatch> out = new ArrayList<>();
        for (BalanceLock l : account(userId).getLocks()) {
            Money atBank = rail.lockRemaining(l.getLockId());
            if (atBank.compareTo(l.getRemaining()) != 0) {
                out.add(new Mismatch(l.getLockId(), l.getRemaining(), atBank));
            }
        }
        return out;
    }
}
