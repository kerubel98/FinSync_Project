package com.finsync.common.exception;

import com.finsync.common.domain.Money;

public class DoubleEntryMismatchException extends InvariantViolationException {
    public DoubleEntryMismatchException(Money totalDebits, Money totalCredits) {
        super(String.format("Double-entry constraint violated (INV-6): Total Debits (%s) must equal Total Credits (%s) and be > 0",
                totalDebits, totalCredits));
    }

    public DoubleEntryMismatchException(String message) {
        super(message);
    }
}
