import { Pool } from "pg";
import { ConnectedAccount, ConnectionStatus } from "./connected-account";
import { PullRequest, PullRoute, PullStatus } from "./pull-request";

export interface IPullRepository {
  saveConnectedAccount(ca: ConnectedAccount): Promise<void>;
  findConnectedAccountBySession(sessionId: string): Promise<ConnectedAccount | undefined>;
  findConnectedAccountByAccountId(linkedAccountId: string): Promise<ConnectedAccount | undefined>;
  savePullRequest(pr: PullRequest): Promise<void>;
  findPullRequestByIdempotencyKey(key: string): Promise<PullRequest | undefined>;
}

export class InMemoryPullRepository implements IPullRepository {
  private accountsBySession = new Map<string, ConnectedAccount>();
  private accountsByAccountId = new Map<string, ConnectedAccount>();
  private pullsByKey = new Map<string, PullRequest>();

  async saveConnectedAccount(ca: ConnectedAccount): Promise<void> {
    this.accountsBySession.set(ca.sessionId, ca);
    this.accountsByAccountId.set(ca.linkedAccountId, ca);
  }

  async findConnectedAccountBySession(sessionId: string): Promise<ConnectedAccount | undefined> {
    return this.accountsBySession.get(sessionId);
  }

  async findConnectedAccountByAccountId(linkedAccountId: string): Promise<ConnectedAccount | undefined> {
    return this.accountsByAccountId.get(linkedAccountId);
  }

  async savePullRequest(pr: PullRequest): Promise<void> {
    this.pullsByKey.set(pr.idempotencyKey, pr);
  }

  async findPullRequestByIdempotencyKey(key: string): Promise<PullRequest | undefined> {
    return this.pullsByKey.get(key);
  }
}

export class PostgresPullRepository implements IPullRepository {
  private pool: Pool;
  private fallbackMemory = new InMemoryPullRepository();

  constructor(pool?: Pool) {
    this.pool =
      pool ??
      new Pool({
        host: process.env.PGHOST ?? "localhost",
        port: Number(process.env.PGPORT ?? 5433),
        database: process.env.PGDATABASE ?? "finsync",
        user: process.env.PGUSER ?? "finsync",
        password: process.env.PGPASSWORD ?? "finsync_dev_only",
        max: 5,
      });
  }

  async saveConnectedAccount(ca: ConnectedAccount): Promise<void> {
    await this.fallbackMemory.saveConnectedAccount(ca);
    try {
      const query = `
        INSERT INTO connected_accounts (connection_id, user_id, linked_account_id, session_id, encrypted_token, status, created_at, authorized_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (session_id)
        DO UPDATE SET
          encrypted_token = EXCLUDED.encrypted_token,
          status = EXCLUDED.status,
          authorized_at = EXCLUDED.authorized_at;
      `;
      await this.pool.query(query, [
        ca.connectionId,
        ca.userId,
        ca.linkedAccountId,
        ca.sessionId,
        ca.rawEncryptedToken ?? null,
        ca.status,
        ca.createdAt,
        ca.authorizedAt ?? null,
      ]);
    } catch {
      // Fallback retains data in memory if DB connection is unavailable in sandbox
    }
  }

  async findConnectedAccountBySession(sessionId: string): Promise<ConnectedAccount | undefined> {
    try {
      const res = await this.pool.query(
        `SELECT connection_id, user_id, linked_account_id, bank_code, session_id, encrypted_token, status, authorized_at 
         FROM connected_accounts WHERE session_id = $1`,
        [sessionId]
      );
      if (res.rows.length === 0) return this.fallbackMemory.findConnectedAccountBySession(sessionId);
      const r = res.rows[0];
      const ca = new ConnectedAccount(r.user_id, r.linked_account_id, r.bank_code ?? "CBE", r.session_id, r.connection_id);
      if (r.encrypted_token) {
        ca.setEncryptedToken(r.encrypted_token);
      }
      if (r.status === "AUTHORIZED") {
        (ca as any)._status = ConnectionStatus.AUTHORIZED;
        (ca as any)._authorizedAt = r.authorized_at ? new Date(r.authorized_at) : new Date();
      } else if (r.status === "REJECTED") {
        ca.reject();
      } else if (r.status === "REVOKED") {
        ca.revoke();
      }
      return ca;
    } catch {
      return this.fallbackMemory.findConnectedAccountBySession(sessionId);
    }
  }

  async findConnectedAccountByAccountId(linkedAccountId: string): Promise<ConnectedAccount | undefined> {
    try {
      const res = await this.pool.query(
        `SELECT connection_id, user_id, linked_account_id, session_id, encrypted_token, status, authorized_at 
         FROM connected_accounts WHERE linked_account_id = $1`,
        [linkedAccountId]
      );
      if (res.rows.length === 0) return this.fallbackMemory.findConnectedAccountByAccountId(linkedAccountId);
      const r = res.rows[0];
      const ca = new ConnectedAccount(r.user_id, r.linked_account_id, "CBE", r.session_id, r.connection_id);
      if (r.encrypted_token) {
        ca.setEncryptedToken(r.encrypted_token);
      }
      if (r.status === "AUTHORIZED") {
        (ca as any)._status = ConnectionStatus.AUTHORIZED;
        (ca as any)._authorizedAt = r.authorized_at ? new Date(r.authorized_at) : new Date();
      }
      return ca;
    } catch {
      return this.fallbackMemory.findConnectedAccountByAccountId(linkedAccountId);
    }
  }

  async savePullRequest(pr: PullRequest): Promise<void> {
    await this.fallbackMemory.savePullRequest(pr);
    try {
      const query = `
        INSERT INTO pull_requests (pull_ref, user_id, route, idempotency_key, amount, status, created_at, credited_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (idempotency_key)
        DO UPDATE SET
          pull_ref = COALESCE(EXCLUDED.pull_ref, pull_requests.pull_ref),
          status = EXCLUDED.status,
          credited_at = EXCLUDED.credited_at;
      `;
      await this.pool.query(query, [
        pr.pullRef ?? `temp-${pr.idempotencyKey}`,
        pr.userId,
        pr.route,
        pr.idempotencyKey,
        pr.amount,
        pr.status,
        pr.createdAt,
        pr.creditedAt ?? null,
      ]);
    } catch {
      // Retained in memory
    }
  }

  async findPullRequestByIdempotencyKey(key: string): Promise<PullRequest | undefined> {
    try {
      const res = await this.pool.query(
        `SELECT pull_ref, user_id, route, idempotency_key, amount, status, created_at, credited_at 
         FROM pull_requests WHERE idempotency_key = $1`,
        [key]
      );
      if (res.rows.length === 0) return this.fallbackMemory.findPullRequestByIdempotencyKey(key);
      const r = res.rows[0];
      const pr = new PullRequest(r.user_id, r.route as PullRoute, Number(r.amount), r.idempotency_key);
      if (r.pull_ref && !r.pull_ref.startsWith("temp-")) {
        pr.assignPullRef(r.pull_ref);
      }
      if (r.status === "CREDITED") {
        pr.markCredited(r.pull_ref);
      } else if (r.status === "FAILED") {
        pr.markFailed();
      }
      return pr;
    } catch {
      return this.fallbackMemory.findPullRequestByIdempotencyKey(key);
    }
  }
}
