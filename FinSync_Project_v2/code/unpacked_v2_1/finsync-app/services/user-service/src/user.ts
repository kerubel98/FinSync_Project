import { createHash, randomUUID } from "crypto";
import jwt from "jsonwebtoken";
import { KYCPack } from "./kyc-pack";
import { KYCStatus, ProofType, Role, ZKProof } from "./types";

/**
 * User (SRP): identity, KYC status, roles. No balances or payments here —
 * those belong to MirrorAccount (ledger-service).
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

  /** R-03: National ID is hashed immediately. Production: use HMAC with a service-held pepper, not bare SHA-256. */
  static register(nationalId: string, phone: string): User {
    return new User(randomUUID(), createHash("sha256").update(nationalId).digest("hex"), phone);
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
