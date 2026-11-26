import { createHmac, randomBytes, timingSafeEqual } from "crypto";

export interface INonceStore { consume(nonce: string): boolean }
export class InMemoryNonceStore implements INonceStore {
  private seen = new Set<string>();
  consume(n: string): boolean { if (this.seen.has(n)) return false; this.seen.add(n); return true; }
}
export interface DeliveryPayload { oid: string; n: string; iat: number; exp: number }
export type Verified = { ok: true; payload: DeliveryPayload } | { ok: false; reason: "MALFORMED" | "BAD_SIGNATURE" | "EXPIRED" };

/**
 * DeliveryQR (SRP): signed token attached to the product. Verification and use are SEPARATE steps so that a failed
 * scan (for example a remote attacker with a photo, failing the location check) does not burn the real customer's code.
 * DEV NOTE: HMAC here; production should sign asymmetrically.
 */
export class DeliveryQR {
  constructor(private readonly secret: string, private readonly nonces: INonceStore) {}
  private sign(b: string) { return createHmac("sha256", this.secret).update(b).digest("base64url"); }

  issue(orderId: string, ttlSeconds = 24 * 3600, now: Date = new Date()): string {
    const iat = Math.floor(now.getTime() / 1000);
    const body = Buffer.from(JSON.stringify({ oid: orderId, n: randomBytes(12).toString("hex"), iat, exp: iat + ttlSeconds })).toString("base64url");
    return `${body}.${this.sign(body)}`;
  }
  verify(token: string, now: Date = new Date()): Verified {
    const p = token.split(".");
    if (p.length !== 2) return { ok: false, reason: "MALFORMED" };
    const a = Buffer.from(p[1]), b = Buffer.from(this.sign(p[0]));
    if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, reason: "BAD_SIGNATURE" };
    let payload: DeliveryPayload;
    try { payload = JSON.parse(Buffer.from(p[0], "base64url").toString()); } catch { return { ok: false, reason: "MALFORMED" }; }
    if (Math.floor(now.getTime() / 1000) > payload.exp) return { ok: false, reason: "EXPIRED" };
    return { ok: true, payload };
  }
  /** Returns false if this code was already used. */
  use(payload: DeliveryPayload): boolean { return this.nonces.consume(payload.n); }
}
