import { createHash, createHmac, randomUUID } from "crypto";
import jwt from "jsonwebtoken";
import { KYCPack } from "./kyc-pack";
import { KYCStatus, ProofType, Role, ZKProof } from "./types";

/**
 * User (SRP): identity, KYC status, roles.
 * R-03: National ID is hashed immediately with a secret pepper (HMAC-SHA256).
 */
export class User {
  readonly userId: string;
  private nationalIdHash: string;
  phone: string;
  roles: Role[];
  kycStatus: KYCStatus;

  private constructor(userId: string, nationalIdHash: string, phone: string) {
    this.userId = userId; this.nationalIdHash = nationalIdHash; this.phone = phone;
    this.roles = [Role.COMMON_USER]; this.kycStatus = KYCStatus.PENDING;
  }

  /**
   * Registers a user and securely hashes the national ID.
   * If pepper is provided (production/KMS), HMAC-SHA256 is used; otherwise bare SHA-256.
   */
  static register(nationalId: string, phone: string, pepper?: string): User {
    const hash = pepper
      ? createHmac("sha256", pepper).update(nationalId).digest("hex")
      : createHash("sha256").update(nationalId).digest("hex");
    return new User(randomUUID(), hash, phone);
  }

  get idHash(): string {
    return this.nationalIdHash;
  }

  generateKYCPack(signingSecret: string): KYCPack {
    if (this.kycStatus !== KYCStatus.VERIFIED) throw new Error(`Cannot generate KYCPack: kycStatus is ${this.kycStatus}`);
    const now = new Date().toISOString();
    const proofs: ZKProof[] = [{ type: ProofType.VERIFIED_HUMAN, proof: "zk-proof-placeholder", issuedAt: now }];
    if (this.roles.includes(Role.MERCHANT)) proofs.push({ type: ProofType.VERIFIED_MERCHANT, proof: "zk-proof-placeholder", issuedAt: now });
    return new KYCPack(this.userId, proofs, jwt.sign({ sub: this.userId }, signingSecret, { expiresIn: "1h" }));
  }

  addRole(role: Role): void { if (!this.roles.includes(role)) this.roles.push(role); }
  verifyIdentity(): boolean { return this.kycStatus === KYCStatus.VERIFIED; }
}
