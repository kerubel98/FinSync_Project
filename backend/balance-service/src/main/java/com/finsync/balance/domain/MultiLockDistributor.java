package com.finsync.balance.domain;

import com.finsync.common.domain.Money;
import java.util.*;

/**
 * MultiLockDistributor: spreads multi-party splits over planned allocations in order,
 * so one single payment can cleanly draw from several distinct bank locks.
 */
public final class MultiLockDistributor {

    public static Map<String, List<BalanceSplit>> distribute(List<Allocation> allocs, List<BalanceSplit> splits) {
        Map<String, List<BalanceSplit>> out = new LinkedHashMap<>();
        List<MutableAllocation> mutableAllocs = new ArrayList<>();
        for (Allocation a : allocs) {
            mutableAllocs.add(new MutableAllocation(a.lockId(), a.amount()));
        }

        int allocIdx = 0;
        for (BalanceSplit s : splits) {
            Money need = s.amount();
            while (need.compareTo(Money.ZERO) > 0) {
                if (allocIdx >= mutableAllocs.size()) {
                    throw new IllegalStateException("Allocations do not cover the splits");
                }
                MutableAllocation current = mutableAllocs.get(allocIdx);
                Money take = need.compareTo(current.left) <= 0 ? need : current.left;
                if (take.compareTo(Money.ZERO) > 0) {
                    out.computeIfAbsent(current.lockId, k -> new ArrayList<>())
                       .add(new BalanceSplit(s.recipientAccountId(), take, s.purpose()));
                    current.left = current.left.minus(take);
                    need = need.minus(take);
                }
                if (current.left.compareTo(Money.ZERO) == 0) {
                    allocIdx++;
                }
            }
        }
        return out;
    }

    private static class MutableAllocation {
        final String lockId;
        Money left;
        MutableAllocation(String lockId, Money left) {
            this.lockId = lockId;
            this.left = left;
        }
    }
}
