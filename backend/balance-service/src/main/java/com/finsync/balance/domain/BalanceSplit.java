package com.finsync.balance.domain;

import com.finsync.common.domain.Money;

/**
 * BalanceSplit: target beneficiary and amount for multi-party payouts.
 */
public record BalanceSplit(String recipientAccountId, Money amount, String purpose) {}
