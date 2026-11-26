package com.finsync.payment.infrastructure.outbox;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class PostgresOutboxRepositoryTest {

    @Test
    @DisplayName("Outbox routes to DLQ on max retries exceeded (AUD-PLAT-015)")
    void testDlqRoutingOnMaxRetries() {
        PostgresOutboxRepository outbox = new PostgresOutboxRepository();
        OutboxEvent event = new OutboxEvent("PAYMENT", "pay-100", "PAYMENT_CREATED", "{\"test\":true}");
        outbox.save(event);

        assertThat(outbox.getPendingEvents(10)).hasSize(1);
        assertThat(outbox.getDlq()).isEmpty();

        // Simulate 4 failures (retries 1..4)
        for (int i = 1; i <= 4; i++) {
            outbox.handleFailure(event.outboxId(), "Kafka broker connection timeout (attempt " + i + ")");
            assertThat(outbox.getPendingEvents(10)).hasSize(1);
            assertThat(outbox.getDlq()).isEmpty();
        }

        // 5th failure exceeds max retries -> moves to DLQ
        outbox.handleFailure(event.outboxId(), "Kafka broker connection timeout (final attempt)");
        assertThat(outbox.getPendingEvents(10)).isEmpty(); // Unblocked!
        assertThat(outbox.getDlq()).hasSize(1);
        assertThat(outbox.getDlq().get(event.outboxId()).lastError()).contains("EXCEEDED_MAX_RETRIES");
    }
}
