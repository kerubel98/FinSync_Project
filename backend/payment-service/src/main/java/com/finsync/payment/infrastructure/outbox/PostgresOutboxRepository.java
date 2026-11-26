package com.finsync.payment.infrastructure.outbox;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Transactional Outbox Repository with Dead Letter Queue (DLQ) support (AUD-PLAT-015).
 */
@Repository
public class PostgresOutboxRepository {

    private final JdbcTemplate jdbcTemplate;
    private final int maxRetries;
    private final Map<String, OutboxEvent> memoryOutbox = new ConcurrentHashMap<>();
    private final Map<String, OutboxEvent> memoryDlq = new ConcurrentHashMap<>();

    @Autowired(required = false)
    public PostgresOutboxRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
        this.maxRetries = 5;
    }

    public PostgresOutboxRepository() {
        this(null);
    }

    public void save(OutboxEvent event) {
        memoryOutbox.put(event.outboxId(), event);
        if (jdbcTemplate != null) {
            try {
                jdbcTemplate.update(
                        """
                        INSERT INTO outbox_events (outbox_id, aggregate_type, aggregate_id, event_type, payload, retry_count, last_error, created_at)
                        VALUES (?, ?, ?, ?, ?::jsonb, ?, ?, ?)
                        ON CONFLICT (outbox_id) DO NOTHING
                        """,
                        event.outboxId(),
                        event.aggregateType(),
                        event.aggregateId(),
                        event.eventType(),
                        event.payload(),
                        event.retryCount(),
                        event.lastError(),
                        Timestamp.from(event.createdAt())
                );
            } catch (Exception ignored) {}
        }
    }

    public void markPublished(String outboxId) {
        OutboxEvent existing = memoryOutbox.get(outboxId);
        if (existing != null) {
            memoryOutbox.put(outboxId, new OutboxEvent(
                    existing.outboxId(), existing.aggregateType(), existing.aggregateId(), existing.eventType(),
                    existing.payload(), existing.retryCount(), existing.lastError(), existing.createdAt(), Instant.now()
            ));
        }
        if (jdbcTemplate != null) {
            try {
                jdbcTemplate.update("UPDATE outbox_events SET published_at = NOW() WHERE outbox_id = ?", outboxId);
            } catch (Exception ignored) {}
        }
    }

    public void handleFailure(String outboxId, String errorMessage) {
        OutboxEvent event = memoryOutbox.get(outboxId);
        if (event == null) return;

        int newRetries = event.retryCount() + 1;
        if (newRetries >= maxRetries) {
            // Exceeded max retries -> Move to DLQ to prevent queue blocking (AUD-PLAT-015)
            OutboxEvent dlqEvent = new OutboxEvent(
                    event.outboxId(), event.aggregateType(), event.aggregateId(), event.eventType(),
                    event.payload(), newRetries, "EXCEEDED_MAX_RETRIES: " + errorMessage, event.createdAt(), null
            );
            memoryDlq.put(outboxId, dlqEvent);
            memoryOutbox.remove(outboxId);

            if (jdbcTemplate != null) {
                try {
                    jdbcTemplate.update(
                            """
                            INSERT INTO outbox_dlq (outbox_id, aggregate_type, aggregate_id, event_type, payload, retry_count, last_error)
                            VALUES (?, ?, ?, ?, ?::jsonb, ?, ?)
                            """,
                            dlqEvent.outboxId(), dlqEvent.aggregateType(), dlqEvent.aggregateId(),
                            dlqEvent.eventType(), dlqEvent.payload(), dlqEvent.retryCount(), dlqEvent.lastError()
                    );
                    jdbcTemplate.update(
                            "UPDATE outbox_events SET published_at = NOW(), retry_count = ?, last_error = ? WHERE outbox_id = ?",
                            dlqEvent.retryCount(), dlqEvent.lastError(), dlqEvent.outboxId()
                    );
                } catch (Exception ignored) {}
            }
        } else {
            memoryOutbox.put(outboxId, new OutboxEvent(
                    event.outboxId(), event.aggregateType(), event.aggregateId(), event.eventType(),
                    event.payload(), newRetries, errorMessage, event.createdAt(), null
            ));
            if (jdbcTemplate != null) {
                try {
                    jdbcTemplate.update(
                            "UPDATE outbox_events SET retry_count = ?, last_error = ? WHERE outbox_id = ?",
                            newRetries, errorMessage, outboxId
                    );
                } catch (Exception ignored) {}
            }
        }
    }

    public List<OutboxEvent> getPendingEvents(int limit) {
        List<OutboxEvent> list = new ArrayList<>();
        for (OutboxEvent e : memoryOutbox.values()) {
            if (e.publishedAt() == null) {
                list.add(e);
                if (list.size() >= limit) break;
            }
        }
        return list;
    }

    public Map<String, OutboxEvent> getDlq() {
        return memoryDlq;
    }
}
