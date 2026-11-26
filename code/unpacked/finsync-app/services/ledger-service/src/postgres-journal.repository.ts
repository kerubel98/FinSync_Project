import { Pool } from "pg";
import { PostingLine } from "./journal";

export interface PostgresConfig {
  host?: string;
  port?: number;
  database?: string;
  user?: string;
  password?: string;
}

export class PostgresJournalRepository {
  private pool: Pool;

  constructor(config?: PostgresConfig) {
    this.pool = new Pool({
      host: config?.host ?? process.env.PGHOST ?? "localhost",
      port: config?.port ?? Number(process.env.PGPORT ?? 5433),
      database: config?.database ?? process.env.PGDATABASE ?? "finsync",
      user: config?.user ?? process.env.PGUSER ?? "finsync",
      password: config?.password ?? process.env.PGPASSWORD ?? "finsync_dev_only",
      max: 10,
    });
  }

  async getOrCreateJournal(ownerId: string, ownerType: "MERCHANT" | "CASHIER" | "PAYER"): Promise<string> {
    const insertRes = await this.pool.query(
      `INSERT INTO journals (owner_id, owner_type)
       VALUES ($1, $2)
       ON CONFLICT (owner_id, owner_type) DO NOTHING
       RETURNING journal_id`,
      [ownerId, ownerType]
    );
    if (insertRes.rows.length > 0) {
      return insertRes.rows[0].journal_id;
    }

    const selectRes = await this.pool.query(
      `SELECT journal_id FROM journals WHERE owner_id = $1 AND owner_type = $2`,
      [ownerId, ownerType]
    );
    return selectRes.rows[0].journal_id;
  }

  async postEntry(journalId: string, ref: string, lines: PostingLine[]): Promise<string> {
    const totalDebits = Math.round(lines.reduce((s, l) => s + (l.debit ?? 0), 0) * 100) / 100;
    const totalCredits = Math.round(lines.reduce((s, l) => s + (l.credit ?? 0), 0) * 100) / 100;
    if (totalDebits !== totalCredits || totalDebits <= 0) {
      throw new Error(`Unbalanced entry rejected: Debits (${totalDebits}) != Credits (${totalCredits}) or zero amount`);
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");

      const entryRes = await client.query(
        `INSERT INTO journal_entries (journal_id, ref) VALUES ($1, $2) RETURNING entry_id`,
        [journalId, ref]
      );
      const entryId = entryRes.rows[0].entry_id;

      for (const line of lines) {
        await client.query(
          `INSERT INTO posting_lines (entry_id, account, debit, credit)
           VALUES ($1, $2, $3, $4)`,
          [entryId, line.account, line.debit ?? null, line.credit ?? null]
        );
      }

      await client.query("COMMIT");
      return entryId;
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  }

  async postAtomicBatch(
    entries: { journalId: string; ref: string; event: string; lines: PostingLine[]; idempotencyKey?: string }[],
    outboxEvent?: { aggregateType: string; aggregateId: string; eventType: string; payload: string }
  ): Promise<{ entryIds: string[]; outboxId?: string }> {
    for (const e of entries) {
      const debits = Math.round(e.lines.reduce((s, l) => s + (l.debit ?? 0), 0) * 100) / 100;
      const credits = Math.round(e.lines.reduce((s, l) => s + (l.credit ?? 0), 0) * 100) / 100;
      if (debits !== credits || debits <= 0) {
        throw new Error(`Unbalanced entry rejected: Debits (${debits}) != Credits (${credits}) or zero amount`);
      }
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");

      // Idempotency check: if outboxEvent is supplied, check if this exact event was already recorded
      if (outboxEvent) {
        const existingOutbox = await client.query(
          `SELECT outbox_id FROM outbox_events WHERE aggregate_id = $1 AND event_type = $2`,
          [outboxEvent.aggregateId, outboxEvent.eventType]
        );
        if (existingOutbox.rows.length > 0) {
          await client.query("COMMIT");
          return { entryIds: [], outboxId: existingOutbox.rows[0].outbox_id };
        }
      }

      const entryIds: string[] = [];

      for (const e of entries) {
        if (e.idempotencyKey) {
          const existing = await client.query(
            `SELECT entry_id FROM journal_entries WHERE journal_id = $1 AND ref = $2`,
            [e.journalId, e.idempotencyKey]
          );
          if (existing.rows.length > 0) {
            entryIds.push(existing.rows[0].entry_id);
            continue;
          }
        }

        const res = await client.query(
          `INSERT INTO journal_entries (journal_id, ref) VALUES ($1, $2) RETURNING entry_id`,
          [e.journalId, e.idempotencyKey ?? e.ref]
        );
        const entryId = res.rows[0].entry_id;

        for (const line of e.lines) {
          await client.query(
            `INSERT INTO posting_lines (entry_id, account, debit, credit)
             VALUES ($1, $2, $3, $4)`,
            [entryId, line.account, line.debit ?? null, line.credit ?? null]
          );
        }
        entryIds.push(entryId);
      }

      let outboxId: string | undefined;
      if (outboxEvent) {
        const outRes = await client.query(
          `INSERT INTO outbox_events (aggregate_type, aggregate_id, event_type, payload)
           VALUES ($1, $2, $3, $4) RETURNING outbox_id`,
          [outboxEvent.aggregateType, outboxEvent.aggregateId, outboxEvent.eventType, outboxEvent.payload]
        );
        outboxId = outRes.rows[0]?.outbox_id;
      }

      await client.query("COMMIT");
      return { entryIds, outboxId };
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  }

  async balance(journalId: string, account: string): Promise<number> {
    const res = await this.pool.query(
      `SELECT (COALESCE(SUM(debit), 0) - COALESCE(SUM(credit), 0)) as net
       FROM posting_lines pl
       JOIN journal_entries je ON pl.entry_id = je.entry_id
       WHERE je.journal_id = $1 AND pl.account = $2`,
      [journalId, account]
    );
    return Number(res.rows[0].net);
  }

  async getJournalEntries(journalId: string): Promise<{ entryId: string; ref: string; lines: PostingLine[] }[]> {
    const res = await this.pool.query(
      `SELECT je.entry_id, je.ref, pl.account, pl.debit, pl.credit
       FROM journal_entries je
       JOIN posting_lines pl ON je.entry_id = pl.entry_id
       WHERE je.journal_id = $1
       ORDER BY je.posted_at ASC`,
      [journalId]
    );
    const map = new Map<string, { entryId: string; ref: string; lines: PostingLine[] }>();
    for (const r of res.rows) {
      if (!map.has(r.entry_id)) {
        map.set(r.entry_id, { entryId: r.entry_id, ref: r.ref, lines: [] });
      }
      map.get(r.entry_id)!.lines.push({
        account: r.account,
        debit: r.debit != null ? Number(r.debit) : undefined,
        credit: r.credit != null ? Number(r.credit) : undefined,
      });
    }
    return Array.from(map.values());
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
