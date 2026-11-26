package com.finsync.merchant.domain;

import com.finsync.common.domain.Money;

import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

public record TillTransaction(
        String txId,
        TillTransactionType type,
        Money amount,
        String reference,
        Instant timestamp
) {
    public TillTransaction(TillTransactionType type, Money amount, String reference) {
        this(UUID.randomUUID().toString(), type, amount, reference, Instant.now());
    }

    public TillTransaction {
        Objects.requireNonNull(txId, "txId must not be null");
        Objects.requireNonNull(type, "type must not be null");
        Objects.requireNonNull(amount, "amount must not be null");
        Objects.requireNonNull(reference, "reference must not be null");
        Objects.requireNonNull(timestamp, "timestamp must not be null");
    }
}
