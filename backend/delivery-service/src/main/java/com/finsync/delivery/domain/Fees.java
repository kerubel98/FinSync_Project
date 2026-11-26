package com.finsync.delivery.domain;

import com.finsync.common.domain.Money;

public record Fees(Money itemTotal, Money deliveryFee, Money serviceFee) {
    public Fees {
        if (itemTotal == null || deliveryFee == null || serviceFee == null) {
            throw new IllegalArgumentException("Fees components cannot be null");
        }
        if (itemTotal.isNegative() || deliveryFee.isNegative() || serviceFee.isNegative()) {
            throw new IllegalArgumentException("Fees cannot be negative");
        }
        if (itemTotal.isZero()) {
            throw new IllegalArgumentException("Item total must be greater than zero");
        }
    }

    public Money total() {
        return itemTotal.plus(deliveryFee).plus(serviceFee);
    }
}
