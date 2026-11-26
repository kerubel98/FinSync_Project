import { Pool } from "pg";
import { User } from "./user";
import { IUserRepository } from "./user.repository";
import { KYCStatus, Role } from "./types";

export interface PostgresConfig {
  host?: string;
  port?: number;
  database?: string;
  user?: string;
  password?: string;
}

export class PostgresUserRepository implements IUserRepository {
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

  async save(user: User): Promise<void> {
    const query = `
      INSERT INTO users (user_id, national_id_hash, phone, kyc_status, roles, updated_at)
      VALUES ($1, $2, $3, $4, $5, NOW())
      ON CONFLICT (user_id) 
      DO UPDATE SET 
        kyc_status = EXCLUDED.kyc_status,
        roles = EXCLUDED.roles,
        updated_at = NOW();
    `;
    await this.pool.query(query, [
      user.userId,
      user.idHash,
      user.phone,
      user.kycStatus,
      user.roles,
    ]);
  }

  async findById(userId: string): Promise<User | undefined> {
    const res = await this.pool.query(
      `SELECT user_id, national_id_hash, phone, kyc_status, roles FROM users WHERE user_id = $1`,
      [userId]
    );
    if (res.rows.length === 0) return undefined;
    const row = res.rows[0];

    // Reconstruct user domain instance
    const user = User.register("temp", row.phone);
    (user as any).userId = row.user_id;
    (user as any).nationalIdHash = row.national_id_hash;
    user.kycStatus = row.kyc_status as KYCStatus;
    user.roles = row.roles as Role[];
    return user;
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
