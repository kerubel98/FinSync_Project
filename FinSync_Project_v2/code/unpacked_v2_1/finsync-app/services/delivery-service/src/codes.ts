import { createHmac, randomBytes, timingSafeEqual } from "crypto";

export interface INonceStore { consume(nonce: string): boolean }
export class InMemoryNonceStore implements INonceStore {
  private seen = new Set<string>();
  consume(n: string): boolean { if (this.seen.has(n)) return false; this.seen.add(n); return true; }
}
export type CodeKind = "PICKUP" | "HANDOVER";
export type CodeBy = "COURIER" | "CUSTOMER";
export interface CodePayload { k: CodeKind; oid: string; by: CodeBy; n: string; iat: number; exp: number }
export type Verified = { ok: true; payload: CodePayload } | { ok: false; reason: "MALFORMED" | "BAD_SIGNATURE" | "EXPIRED" };

/**
 * CodeService (SRP): signed one-time codes for pickup and handover.
 * verify() and use() are separate on purpose: a scan that fails any other check (wrong person, wrong place)
 * must not burn the real person's code. DEV NOTE: HMAC here; production should sign asymmetrically.
 */
export class CodeService {
  constructor(private readonly secret: string, private readonly nonces: INonceStore) {}
  private sign(b: string) { return createHmac("sha256", this.secret).update(b).digest("base64url"); }

  issue(kind: CodeKind, orderId: string, by: CodeBy, ttlSeconds: number, now: Date = new Date()): string {
    const iat = Math.floor(now.getTime() / 1000);
    const p: CodePayload = { k: kind, oid: orderId, by, n: randomBytes(12).toString("hex"), iat, exp: iat + ttlSeconds };
    const body = Buffer.from(JSON.stringify(p)).toString("base64url");
    return `${body}.${this.sign(body)}`;
  }
  verify(token: string, now: Date = new Date()): Verified {
    const p = token.split(".");
    if (p.length !== 2) return { ok: false, reason: "MALFORMED" };
    const a = Buffer.from(p[1]), b = Buffer.from(this.sign(p[0]));
    if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, reason: "BAD_SIGNATURE" };
    let payload: CodePayload;
    try { payload = JSON.parse(Buffer.from(p[0], "base64url").toString()); } catch { return { ok: false, reason: "MALFORMED" }; }
    if (Math.floor(now.getTime() / 1000) > payload.exp) return { ok: false, reason: "EXPIRED" };
    return { ok: true, payload };
  }
  /** Returns false if this code was already used. */
  use(payload: CodePayload): boolean { return this.nonces.consume(payload.n); }
}
