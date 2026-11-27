package com.finsync.balance.domain;

import com.finsync.common.domain.Money;

/**
 * Mismatch: discrepancy between recorded balance and bank lock status discovered during daily reconciliation.
 */
public record Mismatch(String lockId, Money recorded, Money atBank) {}
