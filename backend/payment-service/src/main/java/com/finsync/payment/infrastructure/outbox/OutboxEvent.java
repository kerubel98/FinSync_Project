package com.finsync.payment.infrastructure.outbox;

import java.time.Instant;
import java.util.UUID;

public record OutboxEvent(
        String outboxId,
        String aggregateType,
        String aggregateId,
        String eventType,
        String payload,
        int retryCount,
        String lastError,
        Instant createdAt,
        Instant publishedAt
) {
    public OutboxEvent(String aggregateType, String aggregateId, String eventType, String payload) {
        this(UUID.randomUUID().toString(), aggregateType, aggregateId, eventType, payload, 0, null, Instant.now(), null);
    }
}
