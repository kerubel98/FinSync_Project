import { Pool } from "pg";
import { Kafka, Producer } from "kafkajs";

export interface OutboxConfig {
  pgHost?: string;
  pgPort?: number;
  pgDatabase?: string;
  pgUser?: string;
  pgPassword?: string;
  kafkaBroker?: string;
  kafkaClientId?: string;
  maxRetries?: number;
}

export class TransactionalOutboxWorker {
  private pool: Pool;
  private kafka: Kafka;
  private producer: Producer;
  private isConnected = false;
  private isPolling = false;
  private timer?: NodeJS.Timeout;
  private maxRetries: number;

  constructor(config?: OutboxConfig) {
    this.maxRetries = config?.maxRetries ?? 5;
    this.pool = new Pool({
      host: config?.pgHost ?? process.env.PGHOST ?? "localhost",
      port: config?.pgPort ?? Number(process.env.PGPORT ?? 5433),
      database: config?.pgDatabase ?? process.env.PGDATABASE ?? "finsync",
      user: config?.pgUser ?? process.env.PGUSER ?? "finsync",
      password: config?.pgPassword ?? process.env.PGPASSWORD ?? "finsync_dev_only",
      max: 5,
    });

    const broker = config?.kafkaBroker ?? process.env.KAFKA_BROKER ?? "localhost:9092";
    this.kafka = new Kafka({
      clientId: config?.kafkaClientId ?? "finsync-outbox-worker",
      brokers: [broker],
    });
    this.producer = this.kafka.producer();
  }

  async connect(): Promise<void> {
    if (!this.isConnected) {
      await this.producer.connect();
      this.isConnected = true;
    }
  }

  /**
   * Reads pending events from outbox_events, dispatches to Kafka topics, and marks published.
   */
  async processBatch(limit = 25): Promise<number> {
    await this.connect();

    const client = await this.pool.connect();
    let publishedCount = 0;

    try {
      await client.query("BEGIN");

      // Concurrency-safe read with FOR UPDATE SKIP LOCKED
      const res = await client.query(
        `SELECT outbox_id, aggregate_type, aggregate_id, event_type, payload, retry_count
         FROM outbox_events
         WHERE published_at IS NULL
         ORDER BY created_at ASC
         LIMIT $1
         FOR UPDATE SKIP LOCKED`,
        [limit]
      );

      for (const row of res.rows) {
        let topic = "payment.events";
        if (row.aggregate_type === "LEDGER") topic = "ledger.events";
        if (row.aggregate_type === "DELIVERY") topic = "delivery.events";

        try {
          await this.producer.send({
            topic,
            messages: [
              {
                key: row.aggregate_id,
                value: typeof row.payload === "string" ? row.payload : JSON.stringify(row.payload),
                headers: {
                  eventType: row.event_type,
                  aggregateType: row.aggregate_type,
                  outboxId: row.outbox_id,
                },
              },
            ],
          });

          await client.query(
            `UPDATE outbox_events SET published_at = NOW() WHERE outbox_id = $1`,
            [row.outbox_id]
          );

          publishedCount++;
        } catch (err: any) {
          const currentRetries = Number(row.retry_count ?? 0) + 1;
          const errMsg = err?.message ?? "Kafka send failed";

          if (currentRetries >= this.maxRetries) {
            // Exceeded max retries: route to Dead Letter Queue (DLQ) to unblock pipeline (AUD-PLAT-015)
            await client.query(
              `INSERT INTO outbox_dlq (outbox_id, aggregate_type, aggregate_id, event_type, payload, retry_count, last_error)
               VALUES ($1, $2, $3, $4, $5, $6, $7)`,
              [row.outbox_id, row.aggregate_type, row.aggregate_id, row.event_type, JSON.stringify(row.payload), currentRetries, errMsg]
            );
            await client.query(
              `UPDATE outbox_events SET published_at = NOW(), retry_count = $1, last_error = $2 WHERE outbox_id = $3`,
              [currentRetries, `EXCEEDED_MAX_RETRIES: ${errMsg}`, row.outbox_id]
            );
          } else {
            await client.query(
              `UPDATE outbox_events SET retry_count = $1, last_error = $2 WHERE outbox_id = $3`,
              [currentRetries, errMsg, row.outbox_id]
            );
          }
        }
      }

      await client.query("COMMIT");
      return publishedCount;
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  }

  start(intervalMs = 1500): void {
    if (this.isPolling) return;
    this.isPolling = true;

    const poll = async () => {
      try {
        const count = await this.processBatch();
        if (count > 0) {
          console.log(`[OutboxWorker] Published ${count} events to Kafka.`);
        }
      } catch (err) {
        console.error("[OutboxWorker Error]:", err);
      } finally {
        if (this.isPolling) {
          this.timer = setTimeout(poll, intervalMs);
        }
      }
    };

    poll();
  }

  async stop(): Promise<void> {
    this.isPolling = false;
    if (this.timer) clearTimeout(this.timer);
    if (this.isConnected) {
      await this.producer.disconnect();
      this.isConnected = false;
    }
    await this.pool.end();
  }
}

if (require.main === module) {
  const worker = new TransactionalOutboxWorker();
  console.log("Starting FinSync Transactional Outbox Worker...");
  worker.start();

  process.on("SIGINT", async () => {
    console.log("Shutting down Outbox Worker...");
    await worker.stop();
    process.exit(0);
  });
}
