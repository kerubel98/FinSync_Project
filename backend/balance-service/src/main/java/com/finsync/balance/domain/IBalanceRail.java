package com.finsync.balance.domain;

import com.finsync.common.domain.Money;
import java.time.Instant;
import java.util.List;

/**
 * IBalanceRail: DIP contract for bank lock and multi-draw settlement.
 */
public interface IBalanceRail {
    LockOutcome lockFunds(String fromAccountRef, Money amount, Instant expiresAt, String reference);
    SettleOutcome settleFromLock(String lockId, List<BalanceSplit> splits);
    Money releaseRemainder(String lockId);
    Money lockRemaining(String lockId);
}
