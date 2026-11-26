import test from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { TransactionalOutboxWorker } from "./outbox-worker";

test("TransactionalOutboxWorker - Reads from Postgres outbox and streams to Kafka", async () => {
  const pool = new Pool({
    host: "localhost",
    port: 5433,
    database: "finsync",
    user: "finsync",
    password: "finsync_dev_only",
  });

  const worker = new TransactionalOutboxWorker({
    pgPort: 5433,
    kafkaBroker: "localhost:9092",
    kafkaClientId: `test-worker-${Date.now()}`,
  });

  const testAggregateId = randomUUID();

  try {
    // 1. Seed unpublished events in outbox_events
    await pool.query(
      `INSERT INTO outbox_events (aggregate_type, aggregate_id, event_type, payload)
       VALUES ($1, $2, 'PAYMENT_TEST', $3),
              ($4, $5, 'LEDGER_TEST', $6)`,
      [
        "PAYMENT",
        testAggregateId,
        JSON.stringify({ paymentId: testAggregateId, amount: 250, status: "TEST_PENDING" }),
        "LEDGER",
        testAggregateId,
        JSON.stringify({ ref: testAggregateId, balanced: true }),
      ]
    );

    // 2. Process batch
    const count = await worker.processBatch(50);
    assert.ok(count >= 2, `Expected at least 2 events published, got ${count}`);

    // 3. Verify in PostgreSQL that published_at is set
    const checkRes = await pool.query(
      `SELECT outbox_id, published_at FROM outbox_events WHERE aggregate_id = $1`,
      [testAggregateId]
    );
    assert.equal(checkRes.rows.length, 2);
    for (const row of checkRes.rows) {
      assert.ok(row.published_at !== null, "published_at should be set after Kafka delivery");
    }

    // 4. Test Dead Letter Queue (DLQ) on repeated failure (AUD-PLAT-015)
    const dlqAggregateId = randomUUID();
    const insertDlq = await pool.query(
      `INSERT INTO outbox_events (aggregate_type, aggregate_id, event_type, payload, retry_count)
       VALUES ('PAYMENT', $1, 'FAIL_TEST', '{"fail": true}', 4)
       RETURNING outbox_id`,
      [dlqAggregateId]
    );
    const dlqOutboxId = insertDlq.rows[0].outbox_id;

    // Simulate producer failure for fail test
    const failingWorker = new TransactionalOutboxWorker({
      pgPort: 5433,
      kafkaBroker: "localhost:9092",
      maxRetries: 5,
    });
    // Stub producer send to reject
    (failingWorker as any).producer = {
      connect: async () => {},
      send: async () => { throw new Error("Simulated broker network timeout"); },
    };
    (failingWorker as any).isConnected = true;

    await failingWorker.processBatch(10);

    // Verify row moved to outbox_dlq
    const dlqCheck = await pool.query(
      `SELECT dlq_id, aggregate_id, retry_count, last_error FROM outbox_dlq WHERE outbox_id = $1`,
      [dlqOutboxId]
    );
    assert.equal(dlqCheck.rows.length, 1);
    assert.equal(dlqCheck.rows[0].retry_count, 5);
    assert.match(dlqCheck.rows[0].last_error, /Simulated broker network timeout/);
  } finally {
    await worker.stop();
    await pool.end();
  }
});
