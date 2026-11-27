package com.finsync.balance.domain;

import com.finsync.common.domain.Money;

/**
 * Allocation: portion of a specific bank lock allocated towards a payment or reserve.
 */
public record Allocation(String lockId, Money amount) {}
