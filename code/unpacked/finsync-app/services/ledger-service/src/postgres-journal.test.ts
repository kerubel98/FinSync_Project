import test from "node:test";
import assert from "node:assert/strict";
import { PostgresJournalRepository } from "./postgres-journal.repository";

test("PostgresJournalRepository - Posts balanced double-entry lines and verifies balances in PostgreSQL (5433)", async () => {
  const repo = new PostgresJournalRepository();
  const merchantId = `merch-${Date.now()}`;

  try {
    const journalId = await repo.getOrCreateJournal(merchantId, "MERCHANT");
    assert.ok(journalId);

    // Initial balances are 0
    const initialReceivable = await repo.balance(journalId, "RECEIVABLE");
    assert.equal(initialReceivable, 0);

    // Post sale: Dr RECEIVABLE 350, Cr SALES 350
    await repo.postEntry(journalId, "payment-001", [
      { account: "RECEIVABLE", debit: 350 },
      { account: "SALES", credit: 350 }
    ]);

    const afterSaleReceivable = await repo.balance(journalId, "RECEIVABLE");
    const afterSaleSales = await repo.balance(journalId, "SALES");
    assert.equal(afterSaleReceivable, 350);
    assert.equal(afterSaleSales, -350); // credit balance

    // Post settlement: Dr BANK 350, Cr RECEIVABLE 350
    await repo.postEntry(journalId, "payment-001-settle", [
      { account: "BANK", debit: 350 },
      { account: "RECEIVABLE", credit: 350 }
    ]);

    const finalReceivable = await repo.balance(journalId, "RECEIVABLE");
    const finalBank = await repo.balance(journalId, "BANK");
    assert.equal(finalReceivable, 0); // RECEIVABLE nets out to 0!
    assert.equal(finalBank, 350);      // BANK holds 350!

    // Test postAtomicBatch idempotency
    const batchRef = `batch-ref-${Date.now()}`;
    const batchResult1 = await repo.postAtomicBatch([
      {
        journalId,
        ref: batchRef,
        event: "TEST_EVENT",
        idempotencyKey: batchRef,
        lines: [
          { account: "RECEIVABLE", debit: 100 },
          { account: "SALES", credit: 100 },
        ],
      },
    ]);
    assert.equal(batchResult1.entryIds.length, 1);
    const recvBal1 = await repo.balance(journalId, "RECEIVABLE");
    assert.equal(recvBal1, 100);

    // Re-posting identical batch with same ref must be idempotent (no duplicate posting lines)
    const batchResult2 = await repo.postAtomicBatch([
      {
        journalId,
        ref: batchRef,
        event: "TEST_EVENT",
        idempotencyKey: batchRef,
        lines: [
          { account: "RECEIVABLE", debit: 100 },
          { account: "SALES", credit: 100 },
        ],
      },
    ]);
    assert.equal(batchResult2.entryIds.length, 1);
    const recvBal2 = await repo.balance(journalId, "RECEIVABLE");
    assert.equal(recvBal2, 100, "Idempotent batch must not duplicate receivable balance");

    // Test postAtomicBatch rollback on unbalanced batch
    await assert.rejects(
      async () => {
        await repo.postAtomicBatch([
          {
            journalId,
            ref: `fail-batch-${Date.now()}`,
            event: "FAIL_EVENT",
            lines: [
              { account: "RECEIVABLE", debit: 500 },
              { account: "SALES", credit: 300 }, // unbalanced!
            ],
          },
        ]);
      },
      /Unbalanced entry rejected/
    );
    const recvBalAfterFail = await repo.balance(journalId, "RECEIVABLE");
    assert.equal(recvBalAfterFail, 100, "Unbalanced batch must not modify balances");

    // AUD-PLAT-012: Verify PostgreSQL deferred constraint trigger rejects raw unbalanced SQL at COMMIT
    const { Pool } = await import("pg");
    const rawPool = new Pool({
      host: process.env.PGHOST ?? "localhost",
      port: Number(process.env.PGPORT ?? 5433),
      database: process.env.PGDATABASE ?? "finsync",
      user: process.env.PGUSER ?? "finsync",
      password: process.env.PGPASSWORD ?? "finsync_dev_only",
    });
    const client = await rawPool.connect();
    try {
      await assert.rejects(async () => {
        await client.query("BEGIN");
        const entryRes = await client.query(
          `INSERT INTO journal_entries (journal_id, ref) VALUES ($1, $2) RETURNING entry_id`,
          [journalId, `raw-unbal-${Date.now()}`]
        );
        const rawEntryId = entryRes.rows[0].entry_id;
        await client.query(
          `INSERT INTO posting_lines (entry_id, account, debit) VALUES ($1, 'RECEIVABLE', 250.00)`,
          [rawEntryId]
        );
        await client.query(
          `INSERT INTO posting_lines (entry_id, account, credit) VALUES ($1, 'SALES', 100.00)`,
          [rawEntryId]
        );
        await client.query("COMMIT");
      }, /INV-6 violation/);
      await client.query("ROLLBACK").catch(() => {});
    } finally {
      client.release();
      await rawPool.end();
    }
  } finally {
    await repo.close();
  }
});
