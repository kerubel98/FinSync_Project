import jwt from "jsonwebtoken";
import { ProofType, ZKProof } from "./types";

/**
 * KYCPack (ISP): immutable signed credential bundle for third-party apps.
 * Exposes only getProof / isValid / toJWT — never raw identity.
 * Do not add a raw-identity accessor here.
 */
export class KYCPack {
  readonly userId: string;
  private readonly proofs: ZKProof[];
  readonly issuedAt: string;
  readonly signature: string;

  constructor(userId: string, proofs: ZKProof[], signature: string, issuedAt: string = new Date().toISOString()) {
    this.userId = userId; this.proofs = proofs; this.signature = signature; this.issuedAt = issuedAt;
  }

  getProof(type: ProofType): ZKProof | undefined {
    return this.proofs.find((p) => p.type === type);
  }

  /** Stub: wire in real signature verification against the platform public key before production. */
  isValid(): boolean {
    if (!this.signature) return false;
    const age = Date.now() - new Date(this.issuedAt).getTime();
    return age >= 0 && age <= 30 * 24 * 3600 * 1000;
  }

  toJWT(secret: string): string {
    return jwt.sign(
      { sub: this.userId, proofs: this.proofs.map((p) => ({ type: p.type, issuedAt: p.issuedAt })) },
      secret, { expiresIn: "30d" }
    );
  }
}
