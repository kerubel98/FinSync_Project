import { Pool } from "pg";
import { CreateParams, LineItem, PaymentMode, PaymentRequest, PaymentStatus, Role } from "./payment-request";

export interface PostgresConfig {
  host?: string;
  port?: number;
  database?: string;
  user?: string;
  password?: string;
}

export class PostgresPaymentRepository {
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

  /**
   * Helper to ensure merchant and settlement account exist for foreign key integrity.
   */
  async ensureMerchantWithAccount(merchantId: string, ownerUserId: string, tin: string, accountId: string): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      // Ensure user exists
      await client.query(
        `INSERT INTO users (user_id, national_id_hash, phone, kyc_status, roles)
         VALUES ($1, $2, $3, 'VERIFIED', ARRAY['MERCHANT'])
         ON CONFLICT (user_id) DO NOTHING`,
        [ownerUserId, `hash-${ownerUserId}`, `+2519${Math.floor(10000000 + Math.random() * 90000000)}`]
      );
      // Ensure merchant exists
      await client.query(
        `INSERT INTO merchants (merchant_id, owner_user_id, tin, kind, auth_status)
         VALUES ($1, $2, $3, 'PHYSICAL', 'AUTHORIZED')
         ON CONFLICT (merchant_id) DO NOTHING`,
        [merchantId, ownerUserId, tin]
      );
      // Ensure account exists
      await client.query(
        `INSERT INTO merchant_accounts (account_id, merchant_id, bank_code, masked_number)
         VALUES ($1, $2, 'CBE', '****2210')
         ON CONFLICT (account_id) DO NOTHING`,
        [accountId, merchantId]
      );
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  }

  async save(pr: PaymentRequest): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");

      const queryPR = `
        INSERT INTO payment_requests (
          payment_id, merchant_id, destination_account_id, created_by_role, created_by_id,
          mode, status, assigned_to, total, qr_token, qr_expires_at,
          paid_by_payer_id, paid_by_bank_account_id, cancel_requested_by, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, NOW())
        ON CONFLICT (payment_id) DO UPDATE SET
          status = EXCLUDED.status,
          assigned_to = EXCLUDED.assigned_to,
          qr_token = EXCLUDED.qr_token,
          qr_expires_at = EXCLUDED.qr_expires_at,
          paid_by_payer_id = EXCLUDED.paid_by_payer_id,
          paid_by_bank_account_id = EXCLUDED.paid_by_bank_account_id,
          cancel_requested_by = EXCLUDED.cancel_requested_by,
          updated_at = NOW();
      `;

      await client.query(queryPR, [
        pr.paymentId,
        pr.merchantId,
        pr.destinationAccountId,
        pr.createdBy.role,
        pr.createdBy.id,
        pr.mode,
        pr.status,
        pr.assignedTo ?? null,
        pr.total,
        pr.qr?.token ?? null,
        pr.qr?.expiresAt ?? null,
        pr.paidBy?.payerId ?? null,
        pr.paidBy?.bankAccountId ?? null,
        pr.cancelRequestedBy ?? null,
      ]);

      // Insert line items only once (AUD-PLAT-009: prevent duplicated payment lines on state transitions)
      const existingLines = await client.query(
        `SELECT 1 FROM payment_lines WHERE payment_id = $1 LIMIT 1`,
        [pr.paymentId]
      );
      if (existingLines.rows.length === 0) {
        for (const line of pr.lines) {
          await client.query(
            `INSERT INTO payment_lines (payment_id, item_id, name, unit_price, qty)
             VALUES ($1, $2, $3, $4, $5)`,
            [pr.paymentId, line.itemId, line.name, line.unitPrice, line.qty]
          );
        }
      }

      // Record Transactional Outbox event for Kafka streaming
      await client.query(
        `INSERT INTO outbox_events (aggregate_type, aggregate_id, event_type, payload)
         VALUES ($1, $2, $3, $4)`,
        [
          "PAYMENT",
          pr.paymentId,
          `PAYMENT_${pr.status}`,
          JSON.stringify({
            paymentId: pr.paymentId,
            merchantId: pr.merchantId,
            total: pr.total,
            status: pr.status,
            mode: pr.mode,
            timestamp: new Date().toISOString(),
          }),
        ]
      );

      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  }

  async findById(paymentId: string): Promise<{ paymentId: string; status: PaymentStatus; total: number; lines: LineItem[] } | undefined> {
    const prRes = await this.pool.query(
      `SELECT payment_id, merchant_id, destination_account_id, mode, status, total, qr_token, qr_expires_at, assigned_to
       FROM payment_requests WHERE payment_id = $1`,
      [paymentId]
    );
    if (prRes.rows.length === 0) return undefined;
    const prRow = prRes.rows[0];

    const linesRes = await this.pool.query(
      `SELECT item_id, name, unit_price, qty FROM payment_lines WHERE payment_id = $1`,
      [paymentId]
    );

    const lines: LineItem[] = linesRes.rows.map((r) => ({
      itemId: r.item_id,
      name: r.name,
      unitPrice: Number(r.unit_price),
      qty: r.qty,
    }));

    return {
      paymentId: prRow.payment_id,
      status: prRow.status as PaymentStatus,
      total: Number(prRow.total),
      lines,
    };
  }

  async findEntityById(paymentId: string): Promise<PaymentRequest | undefined> {
    const prRes = await this.pool.query(
      `SELECT payment_id, merchant_id, destination_account_id, created_by_role, created_by_id,
              mode, status, assigned_to, qr_token, qr_expires_at,
              paid_by_payer_id, paid_by_bank_account_id, cancel_requested_by
       FROM payment_requests WHERE payment_id = $1`,
      [paymentId]
    );
    if (prRes.rows.length === 0) return undefined;
    const row = prRes.rows[0];
    const linesRes = await this.pool.query(
      `SELECT item_id, name, unit_price, qty FROM payment_lines WHERE payment_id = $1`,
      [paymentId]
    );
    return PaymentRequest.rehydrate({
      paymentId: row.payment_id,
      merchantId: row.merchant_id,
      destinationAccountId: row.destination_account_id,
      createdBy: { role: row.created_by_role as Role, id: row.created_by_id },
      mode: row.mode as PaymentMode,
      status: row.status as PaymentStatus,
      assignedTo: row.assigned_to ?? undefined,
      qr: row.qr_token ? { token: row.qr_token, expiresAt: new Date(row.qr_expires_at) } : undefined,
      paidBy: row.paid_by_payer_id
        ? { payerId: row.paid_by_payer_id, bankAccountId: row.paid_by_bank_account_id }
        : undefined,
      cancelRequestedBy: row.cancel_requested_by ?? undefined,
      lines: linesRes.rows.map((l) => ({
        itemId: l.item_id,
        name: l.name,
        unitPrice: Number(l.unit_price),
        qty: Number(l.qty),
      })),
    });
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
