import { createHmac, randomBytes, timingSafeEqual } from "crypto";

export interface INonceStore { consume(nonce: string): boolean }   // true only on first use
export class InMemoryNonceStore implements INonceStore {
  private seen = new Set<string>();
  consume(nonce: string): boolean { if (this.seen.has(nonce)) return false; this.seen.add(nonce); return true; }
}

export type TokenKind = "PAYMENT" | "ITEM";
export interface TokenPayload { k: TokenKind; ref: string; mid: string; n: string; iat: number; exp?: number }
export type Validation = { valid: true; payload: TokenPayload } | { valid: false; reason: "MALFORMED" | "BAD_SIGNATURE" | "EXPIRED" | "REPLAYED" };

const b64 = (s: string) => Buffer.from(s).toString("base64url");

/**
 * QRTokenService (SRP): server-issued, signed, timestamped tokens.
 *  PAYMENT tokens: short-lived and single-use. A photo of one cannot be replayed.
 *  ITEM tokens: carry only an item reference + merchant; the live price is read from inventory on scan.
 * DEV NOTE: HMAC here. Production needs an asymmetric signature so the payer app can verify offline with a pinned public key.
 */
export class QRTokenService {
  constructor(private readonly secret: string, private readonly nonces: INonceStore) {}

  private sign(body: string): string { return createHmac("sha256", this.secret).update(body).digest("base64url"); }
  private pack(p: TokenPayload): string { const body = b64(JSON.stringify(p)); return `${body}.${this.sign(body)}`; }

  issuePaymentToken(paymentId: string, merchantId: string, ttlSeconds: number, now: Date = new Date()): { token: string; expiresAt: Date } {
    const iat = Math.floor(now.getTime() / 1000);
    const exp = iat + ttlSeconds;
    return { token: this.pack({ k: "PAYMENT", ref: paymentId, mid: merchantId, n: randomBytes(12).toString("hex"), iat, exp }), expiresAt: new Date(exp * 1000) };
  }
  issueItemToken(itemId: string, merchantId: string, now: Date = new Date()): string {
    return this.pack({ k: "ITEM", ref: itemId, mid: merchantId, n: "item", iat: Math.floor(now.getTime() / 1000) });
  }

  validate(token: string, now: Date = new Date()): Validation {
    const parts = token.split(".");
    if (parts.length !== 2) return { valid: false, reason: "MALFORMED" };
    const [body, sig] = parts;
    const expected = this.sign(body);
    const a = Buffer.from(sig), b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return { valid: false, reason: "BAD_SIGNATURE" };
    let payload: TokenPayload;
    try { payload = JSON.parse(Buffer.from(body, "base64url").toString()); } catch { return { valid: false, reason: "MALFORMED" }; }
    if (payload.exp !== undefined && Math.floor(now.getTime() / 1000) > payload.exp) return { valid: false, reason: "EXPIRED" };
    if (payload.k === "PAYMENT" && !this.nonces.consume(payload.n)) return { valid: false, reason: "REPLAYED" };
    return { valid: true, payload };
  }
}
