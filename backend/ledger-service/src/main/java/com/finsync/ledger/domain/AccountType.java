package com.finsync.ledger.domain;

/**
 * Standard double-entry chart of accounts conforming to PostgreSQL schema check constraints.
 */
public enum AccountType {
    RECEIVABLE,
    SALES,
    BANK,
    PENDING_COLLECTION,
    DUE_TO_MERCHANT
}
