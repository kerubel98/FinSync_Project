import { Pool } from "pg";
import { Merchant, MerchantAccount, MerchantKind, AuthStatus } from "./merchant";
import { Cashier, IOwnershipLookup, OwnedBusiness } from "./cashier";
import {
  GovernancePolicy,
  IGovernanceRule,
  CartCreationRule,
  ApprovalRule,
  DiscountRule,
  CashierLimitRule,
  QrExpiryRule,
} from "./governance-policy";
import { InventoryItem } from "./inventory";
import { TillSession } from "./till-session";

export interface PostgresConfig {
  host?: string;
  port?: number;
  database?: string;
  user?: string;
  password?: string;
}

export class PostgresMerchantRepository implements IOwnershipLookup {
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

  // --- IOwnershipLookup implementation ---
  async businessesOwnedBy(userId: string): Promise<OwnedBusiness[]> {
    const res = await this.pool.query(
      `SELECT merchant_id, tin FROM merchants WHERE owner_user_id = $1`,
      [userId]
    );
    return res.rows.map((r) => ({
      merchantId: r.merchant_id,
      tin: r.tin,
    }));
  }

  // --- Merchant CRUD ---
  async saveMerchant(merchant: Merchant): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO merchants (merchant_id, owner_user_id, tin, kind, auth_status, updated_at)
         VALUES ($1, $2, $3, $4, $5, NOW())
         ON CONFLICT (merchant_id)
         DO UPDATE SET
           tin = EXCLUDED.tin,
           kind = EXCLUDED.kind,
           auth_status = EXCLUDED.auth_status,
           updated_at = NOW()`,
        [merchant.merchantId, merchant.ownerUserId, merchant.tin, merchant.kind, merchant.authStatus]
      );

      for (const account of merchant.getAccounts()) {
        await client.query(
          `INSERT INTO merchant_accounts (account_id, merchant_id, bank_code, masked_number)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (account_id)
           DO UPDATE SET
             bank_code = EXCLUDED.bank_code,
             masked_number = EXCLUDED.masked_number`,
          [account.accountId, merchant.merchantId, account.bankCode, account.maskedNumber]
        );
      }

      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  }

  async findMerchantById(merchantId: string): Promise<Merchant | undefined> {
    const mRes = await this.pool.query(
      `SELECT merchant_id, owner_user_id, tin, kind, auth_status FROM merchants WHERE merchant_id = $1`,
      [merchantId]
    );
    if (mRes.rows.length === 0) return undefined;
    const mRow = mRes.rows[0];

    const merchant = new Merchant(
      mRow.owner_user_id,
      mRow.tin,
      mRow.kind as MerchantKind,
      mRow.merchant_id
    );
    merchant.authStatus = mRow.auth_status as AuthStatus;

    const accRes = await this.pool.query(
      `SELECT account_id, bank_code, masked_number FROM merchant_accounts WHERE merchant_id = $1`,
      [merchantId]
    );
    for (const aRow of accRes.rows) {
      merchant.addAccount(new MerchantAccount(aRow.account_id, aRow.bank_code, aRow.masked_number));
    }

    return merchant;
  }

  // --- Cashier CRUD ---
  async saveCashier(cashier: Cashier): Promise<void> {
    await this.pool.query(
      `INSERT INTO cashiers (cashier_id, user_id, merchant_id, active)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (cashier_id)
       DO UPDATE SET
         active = EXCLUDED.active`,
      [cashier.cashierId, cashier.userId, cashier.merchantId, cashier.active]
    );
  }

  async findCashierById(cashierId: string): Promise<Cashier | undefined> {
    const res = await this.pool.query(
      `SELECT cashier_id, user_id, merchant_id, active FROM cashiers WHERE cashier_id = $1`,
      [cashierId]
    );
    if (res.rows.length === 0) return undefined;
    const r = res.rows[0];
    const c = new Cashier(r.user_id, r.merchant_id, r.cashier_id);
    c.active = r.active;
    return c;
  }

  async countActiveCashierships(userId: string): Promise<number> {
    const res = await this.pool.query(
      `SELECT COUNT(*)::int as cnt FROM cashiers WHERE user_id = $1 AND active = TRUE`,
      [userId]
    );
    return res.rows[0]?.cnt ?? 0;
  }

  // --- Governance CRUD ---
  async saveGovernancePolicy(merchantId: string, policy: GovernancePolicy, changedBy = "system"): Promise<void> {
    const rulesObj: Record<string, any> = {};
    for (const r of policy.getRules()) {
      rulesObj[r.id] = { ...r };
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");

      // Check previous rules for audit
      const prev = await client.query(
        `SELECT rules FROM governance_policies WHERE merchant_id = $1`,
        [merchantId]
      );
      const beforeRules = prev.rows.length > 0 ? prev.rows[0].rules : null;

      await client.query(
        `INSERT INTO governance_policies (merchant_id, rules, updated_at)
         VALUES ($1, $2, NOW())
         ON CONFLICT (merchant_id)
         DO UPDATE SET
           rules = EXCLUDED.rules,
           updated_at = NOW()`,
        [merchantId, JSON.stringify(rulesObj)]
      );

      // Record audit log for rules changed
      await client.query(
        `INSERT INTO governance_audit_log (merchant_id, changed_by, rule_id, before_state, after_state)
         VALUES ($1, $2, $3, $4, $5)`,
        [merchantId, changedBy, "policy_update", beforeRules ? JSON.stringify(beforeRules) : null, JSON.stringify(rulesObj)]
      );

      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  }

  async findGovernancePolicy(merchantId: string): Promise<GovernancePolicy | undefined> {
    const res = await this.pool.query(
      `SELECT rules FROM governance_policies WHERE merchant_id = $1`,
      [merchantId]
    );
    if (res.rows.length === 0) return undefined;
    const json = res.rows[0].rules;

    const rules: IGovernanceRule[] = [];
    if (json["cart-creation"]) rules.push(new CartCreationRule(json["cart-creation"].enabled));
    if (json["approval"]) rules.push(new ApprovalRule(json["approval"].threshold));
    if (json["discount"]) rules.push(new DiscountRule(json["discount"].cashierMayOffer));
    if (json["cashier-limit"]) rules.push(new CashierLimitRule(json["cashier-limit"].maxPayment));
    if (json["qr-expiry"]) rules.push(new QrExpiryRule(json["qr-expiry"].ttlSeconds));

    return new GovernancePolicy(rules);
  }

  // --- Inventory CRUD & IPriceSource ---
  async saveInventoryItem(item: InventoryItem): Promise<void> {
    await this.pool.query(
      `INSERT INTO inventory_items (merchant_id, item_id, name, price, updated_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (merchant_id, item_id)
       DO UPDATE SET
         name = EXCLUDED.name,
         price = EXCLUDED.price,
         updated_at = NOW()`,
      [item.merchantId, item.itemId, item.name, item.currentPrice]
    );
  }

  async lookupInventory(merchantId: string, itemId: string): Promise<{ name: string; price: number } | undefined> {
    const res = await this.pool.query(
      `SELECT name, price FROM inventory_items WHERE merchant_id = $1 AND item_id = $2`,
      [merchantId, itemId]
    );
    if (res.rows.length === 0) return undefined;
    return {
      name: res.rows[0].name,
      price: Number(res.rows[0].price),
    };
  }

  // --- Till Sessions CRUD ---
  private tillSessions: Map<string, TillSession> = new Map();

  async ensureTillTable(): Promise<void> {
    try {
      await this.pool.query(`
        CREATE TABLE IF NOT EXISTS till_sessions (
          session_id VARCHAR(100) PRIMARY KEY,
          merchant_id UUID NOT NULL REFERENCES merchants(merchant_id) ON DELETE CASCADE,
          cashier_id UUID NOT NULL REFERENCES cashiers(cashier_id) ON DELETE RESTRICT,
          register_id VARCHAR(50) NOT NULL,
          status VARCHAR(20) NOT NULL CHECK (status IN ('OPEN', 'CLOSED', 'BALANCED', 'DISCREPANCY')),
          opening_float NUMERIC(12,2) NOT NULL DEFAULT 0.00,
          cash_sales NUMERIC(12,2) NOT NULL DEFAULT 0.00,
          qr_sales NUMERIC(12,2) NOT NULL DEFAULT 0.00,
          cash_drops NUMERIC(12,2) NOT NULL DEFAULT 0.00,
          expected_cash NUMERIC(12,2) NOT NULL DEFAULT 0.00,
          counted_cash NUMERIC(12,2),
          cash_variance NUMERIC(12,2),
          opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          closed_at TIMESTAMPTZ,
          closing_notes TEXT,
          transactions JSONB DEFAULT '[]'
        );
        CREATE INDEX IF NOT EXISTS idx_till_active ON till_sessions(merchant_id, register_id, status);
      `);
    } catch {
      // Table creation fallback
    }
  }

  async saveTillSession(session: TillSession): Promise<void> {
    this.tillSessions.set(session.sessionId, session);
    try {
      await this.ensureTillTable();
      await this.pool.query(
        `INSERT INTO till_sessions (
          session_id, merchant_id, cashier_id, register_id, status,
          opening_float, cash_sales, qr_sales, cash_drops, expected_cash,
          counted_cash, cash_variance, opened_at, closed_at, closing_notes, transactions
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
        ON CONFLICT (session_id) DO UPDATE SET
          status = EXCLUDED.status,
          cash_sales = EXCLUDED.cash_sales,
          qr_sales = EXCLUDED.qr_sales,
          cash_drops = EXCLUDED.cash_drops,
          expected_cash = EXCLUDED.expected_cash,
          counted_cash = EXCLUDED.counted_cash,
          cash_variance = EXCLUDED.cash_variance,
          closed_at = EXCLUDED.closed_at,
          closing_notes = EXCLUDED.closing_notes,
          transactions = EXCLUDED.transactions`,
        [
          session.sessionId, session.merchantId, session.cashierId, session.registerId, session.status,
          session.openingFloat, session.cashSales, session.qrSales, session.cashDrops, session.expectedCash,
          session.countedCash ?? null, session.cashVariance ?? null, session.openedAt, session.closedAt ?? null,
          session.closingNotes ?? null, JSON.stringify(session.transactions)
        ]
      );
    } catch {
      // In-memory fallback
    }
  }

  async findTillSessionById(sessionId: string): Promise<TillSession | null> {
    if (this.tillSessions.has(sessionId)) return this.tillSessions.get(sessionId)!;
    try {
      await this.ensureTillTable();
      const res = await this.pool.query(`SELECT * FROM till_sessions WHERE session_id = $1`, [sessionId]);
      if (res.rows.length === 0) return null;
      const r = res.rows[0];
      const s = new TillSession(r.merchant_id, r.cashier_id, r.register_id, Number(r.opening_float), r.session_id, r.opened_at);
      s.status = r.status;
      s.cashSales = Number(r.cash_sales);
      s.qrSales = Number(r.qr_sales);
      s.cashDrops = Number(r.cash_drops);
      s.countedCash = r.counted_cash ? Number(r.counted_cash) : undefined;
      s.cashVariance = r.cash_variance ? Number(r.cash_variance) : undefined;
      s.closedAt = r.closed_at;
      s.closingNotes = r.closing_notes;
      s.transactions = r.transactions ?? [];
      this.tillSessions.set(s.sessionId, s);
      return s;
    } catch {
      return null;
    }
  }

  async findActiveTillSession(merchantId: string, registerId: string): Promise<TillSession | null> {
    for (const s of this.tillSessions.values()) {
      if (s.merchantId === merchantId && s.registerId === registerId && s.status === "OPEN") {
        return s;
      }
    }
    try {
      await this.ensureTillTable();
      const res = await this.pool.query(
        `SELECT session_id FROM till_sessions WHERE merchant_id = $1 AND register_id = $2 AND status = 'OPEN'`,
        [merchantId, registerId]
      );
      if (res.rows.length === 0) return null;
      return this.findTillSessionById(res.rows[0].session_id);
    } catch {
      return null;
    }
  }

  async findActiveCashierSession(cashierId: string): Promise<TillSession | null> {
    for (const s of this.tillSessions.values()) {
      if (s.cashierId === cashierId && s.status === "OPEN") {
        return s;
      }
    }
    try {
      await this.ensureTillTable();
      const res = await this.pool.query(
        `SELECT session_id FROM till_sessions WHERE cashier_id = $1 AND status = 'OPEN'`,
        [cashierId]
      );
      if (res.rows.length === 0) return null;
      return this.findTillSessionById(res.rows[0].session_id);
    } catch {
      return null;
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
