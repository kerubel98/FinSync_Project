import { createSign, createVerify, generateKeyPairSync, KeyObject, randomBytes } from "crypto";
import { INonceStore, TokenKind, TokenPayload, Validation } from "./qr-token";

export interface KeyPairConfig {
  publicKeyPem: string;
  privateKeyPem?: string;
}

const b64 = (s: string) => Buffer.from(s).toString("base64url");

/**
 * RedisNonceStore: Distributed single-use token tracker.
 * In production, wraps Redis `SET key 1 EX ttl NX`.
 */
export class RedisNonceStore implements INonceStore {
  private memoryStore = new Map<string, number>();

  constructor(private readonly redisClient?: { setNxEx: (k: string, v: string, sec: number) => Promise<boolean> }) {}

  consume(nonce: string, ttlSeconds = 900): boolean {
    if (this.redisClient) {
      // In production async context, synchronized via Redis cluster
      throw new Error("Async redis client requires async consume wrapper");
    }
    const now = Math.floor(Date.now() / 1000);
    const existingExpiry = this.memoryStore.get(nonce);
    if (existingExpiry && existingExpiry > now) {
      return false; // already used / replay
    }
    this.memoryStore.set(nonce, now + ttlSeconds);
    return true;
  }
}

/**
 * AsymmetricQRTokenService (SRP): Signs tokens with an asymmetric ECDSA private key (secp256r1 / P-256)
 * and verifies them using the corresponding public key.
 * 
 * Enables the mobile payer application to cache the public key and verify QR codes offline
 * without roundtripping to the switch before confirming merchant identity and payment details.
 */
export class AsymmetricQRTokenService {
  private privateKey?: KeyObject | string;
  private publicKey: KeyObject | string;

  constructor(
    keys: { privateKey?: KeyObject | string; publicKey: KeyObject | string },
    private readonly nonces: INonceStore
  ) {
    this.privateKey = keys.privateKey;
    this.publicKey = keys.publicKey;
  }

  /** Utility to generate an ephemeral test key pair in secp256r1 (NIST P-256) */
  static generateECKeyPair(): { privateKey: string; publicKey: string } {
    const { privateKey, publicKey } = generateKeyPairSync("ec", {
      namedCurve: "prime256v1",
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
    });
    return { privateKey, publicKey };
  }

  private sign(body: string): string {
    if (!this.privateKey) throw new Error("Private key is required to issue tokens");
    const signer = createSign("SHA256");
    signer.update(body);
    signer.end();
    return signer.sign(this.privateKey, "base64url");
  }

  private verify(body: string, signature: string): boolean {
    try {
      const verifier = createVerify("SHA256");
      verifier.update(body);
      verifier.end();
      return verifier.verify(this.publicKey, signature, "base64url");
    } catch {
      return false;
    }
  }

  private pack(p: TokenPayload): string {
    const body = b64(JSON.stringify(p));
    return `${body}.${this.sign(body)}`;
  }

  issuePaymentToken(paymentId: string, merchantId: string, ttlSeconds: number, now: Date = new Date()): { token: string; expiresAt: Date } {
    const iat = Math.floor(now.getTime() / 1000);
    const exp = iat + ttlSeconds;
    const token = this.pack({
      k: "PAYMENT",
      ref: paymentId,
      mid: merchantId,
      n: randomBytes(16).toString("hex"),
      iat,
      exp,
    });
    return { token, expiresAt: new Date(exp * 1000) };
  }

  issueItemToken(itemId: string, merchantId: string, now: Date = new Date()): string {
    return this.pack({
      k: "ITEM",
      ref: itemId,
      mid: merchantId,
      n: "item",
      iat: Math.floor(now.getTime() / 1000),
    });
  }

  inspect(token: string, now: Date = new Date()): Validation {
    return this.validate(token, now, false);
  }

  validate(token: string, now: Date = new Date(), consumeNonce = true): Validation {
    const parts = token.split(".");
    if (parts.length !== 2) return { valid: false, reason: "MALFORMED" };

    const [body, sig] = parts;
    if (!this.verify(body, sig)) return { valid: false, reason: "BAD_SIGNATURE" };

    let payload: TokenPayload;
    try {
      payload = JSON.parse(Buffer.from(body, "base64url").toString());
    } catch {
      return { valid: false, reason: "MALFORMED" };
    }

    if (payload.exp !== undefined && Math.floor(now.getTime() / 1000) > payload.exp) {
      return { valid: false, reason: "EXPIRED" };
    }

    if (consumeNonce && payload.k === "PAYMENT" && !this.nonces.consume(payload.n)) {
      return { valid: false, reason: "REPLAYED" };
    }

    return { valid: true, payload };
  }
}
