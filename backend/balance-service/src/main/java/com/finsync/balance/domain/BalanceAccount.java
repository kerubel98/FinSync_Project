package com.finsync.balance.domain;

import com.finsync.common.domain.Money;
import java.util.*;

/**
 * BalanceAccount (SRP): customer's FinSync balance. It is NOT a custodial bank balance copy.
 * It records the bank locks made by top-ups (what is left in each) and the reserves held for deliveries.
 *   total = sum of remaining across all bank locks;
 *   reserved = held delivery reserves;
 *   available = total - reserved.
 * Neither total nor available can go negative.
 * Spending draws from the oldest lock first (plan -> commit).
 */
public class BalanceAccount {
    private final String userId;
    private final List<BalanceLock> locks = new ArrayList<>();
    private final Map<String, BalanceReserve> reserves = new HashMap<>();
    /** Set when a payout partly failed at the bank. Spending stops until investigated. */
    private boolean needsAttention = false;

    public BalanceAccount(String userId) {
        this.userId = Objects.requireNonNull(userId, "userId must not be null");
    }

    public String getUserId() { return userId; }
    public boolean isNeedsAttention() { return needsAttention; }
    public void setNeedsAttention(boolean needsAttention) { this.needsAttention = needsAttention; }

    public Money getTotal() {
        return locks.stream()
                .map(BalanceLock::getRemaining)
                .reduce(Money.ZERO, Money::plus);
    }

    public Money getReserved() {
        return reserves.values().stream()
                .filter(r -> r.getStatus() == BalanceReserve.Status.HELD)
                .map(BalanceReserve::getAmount)
                .reduce(Money.ZERO, Money::plus);
    }

    public Money getAvailable() {
        Money avail = getTotal().minus(getReserved());
        return avail.compareTo(Money.ZERO) >= 0 ? avail : Money.ZERO;
    }

    public List<BalanceLock> getLocks() {
        return Collections.unmodifiableList(locks);
    }

    public void addLock(String lockId, String bankAccountId, Money amount) {
        if (amount == null || amount.compareTo(Money.ZERO) <= 0) {
            throw new IllegalArgumentException("A top-up must be positive");
        }
        locks.add(new BalanceLock(lockId, bankAccountId, amount));
    }

    private void guard() {
        if (needsAttention) {
            throw new IllegalStateException("Account needs checking before it can be used");
        }
    }

    public BalanceReserve reserve(String orderId, Money amount) {
        guard();
        if (amount == null || amount.compareTo(Money.ZERO) <= 0) {
            throw new IllegalArgumentException("A reserve must be positive");
        }
        if (amount.compareTo(getAvailable()) > 0) {
            throw new IllegalStateException("Not enough available balance");
        }
        BalanceReserve r = new BalanceReserve(orderId, amount);
        reserves.put(r.getReserveId(), r);
        return r;
    }

    public BalanceReserve getReserve(String reserveId) {
        BalanceReserve r = reserves.get(reserveId);
        if (r == null) throw new IllegalArgumentException("Unknown reserve: " + reserveId);
        return r;
    }

    public void releaseReserve(String reserveId) {
        BalanceReserve r = getReserve(reserveId);
        if (r.getStatus() != BalanceReserve.Status.HELD) {
            throw new IllegalStateException("Reserve is " + r.getStatus());
        }
        r.setStatus(BalanceReserve.Status.RELEASED);
    }

    public void markReservePaid(String reserveId) {
        BalanceReserve r = getReserve(reserveId);
        if (r.getStatus() != BalanceReserve.Status.HELD) {
            throw new IllegalStateException("Reserve is " + r.getStatus());
        }
        r.setStatus(BalanceReserve.Status.PAID);
    }

    /** Oldest lock first. Does not change account state; commit() applies it. */
    public List<Allocation> plan(Money amount) {
        if (amount == null || amount.compareTo(Money.ZERO) <= 0) {
            throw new IllegalArgumentException("Amount must be positive");
        }
        Money need = amount;
        List<Allocation> out = new ArrayList<>();
        for (BalanceLock l : locks) {
            if (need.compareTo(Money.ZERO) <= 0) break;
            Money take = need.compareTo(l.getRemaining()) <= 0 ? need : l.getRemaining();
            if (take.compareTo(Money.ZERO) > 0) {
                out.add(new Allocation(l.getLockId(), take));
                need = need.minus(take);
            }
        }
        if (need.compareTo(Money.ZERO) > 0) {
            throw new IllegalStateException("Not enough locked balance");
        }
        return out;
    }

    /** Reduce locks by what the bank has actually settled. */
    public void commit(List<Allocation> allocs) {
        for (Allocation a : allocs) {
            BalanceLock l = locks.stream()
                    .filter(x -> x.getLockId().equals(a.lockId()))
                    .findFirst()
                    .orElseThrow(() -> new IllegalStateException("Lock not found: " + a.lockId()));
            if (a.amount().compareTo(l.getRemaining()) > 0) {
                throw new IllegalStateException("Allocation exceeds lock remaining balance");
            }
            l.setRemaining(l.getRemaining().minus(a.amount()));
        }
    }

    /** Locks that can be given back whole without leaving held reserves uncovered. */
    public List<BalanceLock> releasableLocks() {
        List<BalanceLock> out = new ArrayList<>();
        Money total = getTotal();
        Money reserved = getReserved();
        for (BalanceLock l : locks) {
            if (l.getRemaining().compareTo(Money.ZERO) > 0 && total.minus(l.getRemaining()).compareTo(reserved) >= 0) {
                out.add(l);
            }
        }
        return out;
    }

    public void markLockReleased(String lockId) {
        locks.stream()
                .filter(x -> x.getLockId().equals(lockId))
                .findFirst()
                .ifPresent(l -> l.setRemaining(Money.ZERO));
    }
}
