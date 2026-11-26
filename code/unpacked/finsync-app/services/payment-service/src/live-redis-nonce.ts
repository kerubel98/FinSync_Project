import Redis from "ioredis";
import { INonceStore } from "./qr-token";

export interface RedisConfig {
  host?: string;
  port?: number;
  password?: string;
  keyPrefix?: string;
}

/**
 * LiveRedisNonceStore (SRP): Connects to live Redis cluster/instance.
 * Implements atomic distributed single-use token tracking via `SET key 1 EX ttl NX`.
 */
export class LiveRedisNonceStore implements INonceStore {
  private redis: Redis;
  private prefix: string;
  private localFallback = new Map<string, number>();

  constructor(config?: RedisConfig) {
    this.prefix = config?.keyPrefix ?? "finsync:nonce:";
    this.redis = new Redis({
      host: config?.host ?? process.env.REDIS_HOST ?? "localhost",
      port: config?.port ?? Number(process.env.REDIS_PORT ?? 6379),
      password: config?.password ?? process.env.REDIS_PASSWORD,
      lazyConnect: true,
      maxRetriesPerRequest: 2,
    });
  }

  async connect(): Promise<void> {
    if (this.redis.status === "wait") {
      await this.redis.connect();
    }
  }

  /**
   * Atomic single-use check. Returns true on first use, false on subsequent replays.
   */
  async consumeAsync(nonce: string, ttlSeconds = 900): Promise<boolean> {
    try {
      await this.connect();
      const key = `${this.prefix}${nonce}`;
      // SET key 1 EX ttl NX returns "OK" if key was set, or null if key already exists
      const result = await this.redis.set(key, "1", "EX", ttlSeconds, "NX");
      return result === "OK";
    } catch {
      // Fallback to in-memory if Redis temporarily unreachable
      return this.consume(nonce, ttlSeconds);
    }
  }

  /** Synchronous interface implementation */
  consume(nonce: string, ttlSeconds = 900): boolean {
    const now = Math.floor(Date.now() / 1000);
    const exp = this.localFallback.get(nonce);
    if (exp && exp > now) return false;
    this.localFallback.set(nonce, now + ttlSeconds);
    // Fire background async set to Redis
    this.redis.set(`${this.prefix}${nonce}`, "1", "EX", ttlSeconds, "NX").catch(() => {});
    return true;
  }

  async disconnect(): Promise<void> {
    this.redis.disconnect();
  }
}
