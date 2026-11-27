import { Kafka, Consumer } from "kafkajs";
import { PostgresJournalRepository } from "./postgres-journal.repository";

export interface LedgerEventMessage {
  eventType: string;
  aggregateId: string;
  merchantId?: string;
  amount?: number;
  ref?: string;
}

/**
 * Consumes payment.events and delivery.events from Kafka to trigger
 * idempotent double-entry settlement postings (AUD-PLAT-011).
 */
export class LedgerEventConsumer {
  private consumer: Consumer;
  private isConnected = false;

  constructor(
    private readonly repo: PostgresJournalRepository,
    broker = process.env.KAFKA_BROKER ?? "localhost:9092",
    groupId = process.env.KAFKA_LEDGER_GROUP ?? "finsync-ledger-consumer"
  ) {
    const kafka = new Kafka({ clientId: "finsync-ledger-consumer", brokers: [broker] });
    this.consumer = kafka.consumer({ groupId });
  }

  async handleEvent(msg: LedgerEventMessage): Promise<boolean> {
    if (msg.eventType !== "PAYMENT_SETTLED" || !msg.merchantId || typeof msg.amount !== "number" || msg.amount <= 0) {
      return false;
    }
    const journalId = await this.repo.getOrCreateJournal(msg.merchantId, "MERCHANT");
    const ref = msg.ref ?? msg.aggregateId;
    await this.repo.postAtomicBatch([
      {
        journalId,
        ref,
        event: "KAFKA_PAYMENT_SETTLED",
        idempotencyKey: `kafka-${msg.aggregateId}-${msg.eventType}`,
        lines: [
          { account: "BANK", debit: Math.round(msg.amount * 100) / 100 },
          { account: "RECEIVABLE", credit: Math.round(msg.amount * 100) / 100 },
        ],
      },
    ]);
    return true;
  }

  async start(): Promise<void> {
    if (this.isConnected) return;
    await this.consumer.connect();
    this.isConnected = true;
    await this.consumer.subscribe({ topics: ["payment.events", "delivery.events"], fromBeginning: false });
    await this.consumer.run({
      eachMessage: async ({ message }) => {
        if (!message.value) return;
        try {
          const parsed = JSON.parse(message.value.toString()) as LedgerEventMessage;
          const eventType = message.headers?.eventType?.toString() ?? parsed.eventType;
          const aggregateId = message.key?.toString() ?? parsed.aggregateId;
          await this.handleEvent({ ...parsed, eventType, aggregateId });
        } catch (err) {
          console.error("[LedgerEventConsumer] Failed to process message:", err);
        }
      },
    });
  }

  async stop(): Promise<void> {
    if (this.isConnected) {
      await this.consumer.disconnect();
      this.isConnected = false;
    }
  }
}
