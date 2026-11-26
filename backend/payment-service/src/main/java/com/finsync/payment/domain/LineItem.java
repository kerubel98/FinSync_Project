package com.finsync.payment.domain;

import com.finsync.common.domain.Money;

import java.util.Objects;

public record LineItem(
        String itemId,
        String name,
        Money unitPrice,
        int qty
) {
    public LineItem {
        Objects.requireNonNull(itemId, "itemId must not be null");
        Objects.requireNonNull(name, "name must not be null");
        Objects.requireNonNull(unitPrice, "unitPrice must not be null");
        if (qty <= 0) {
            throw new IllegalArgumentException("Quantity must be a positive whole number");
        }
    }

    public Money lineTotal() {
        return unitPrice.multiply(qty);
    }
}
