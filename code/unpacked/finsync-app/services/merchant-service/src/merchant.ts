import { randomUUID } from "crypto";

export type MerchantKind = "PHYSICAL" | "VIRTUAL";
export type AuthStatus = "PENDING" | "AUTHORIZED" | "REJECTED";

/** A settlement account the merchant registered. The ONLY valid destination for money. */
export class MerchantAccount {
  constructor(readonly accountId: string, readonly bankCode: string, readonly maskedNumber: string) {}
}

/** Merchant (SRP): business identity, TIN and authorization. Virtual-only merchants need extra checks. */
export class Merchant {
  readonly merchantId: string;
  authStatus: AuthStatus = "PENDING";
  private accounts = new Map<string, MerchantAccount>();

  constructor(readonly ownerUserId: string, readonly tin: string, readonly kind: MerchantKind, merchantId?: string) {
    this.merchantId = merchantId ?? randomUUID();
  }

  addAccount(a: MerchantAccount): void { this.accounts.set(a.accountId, a); }
  getAccounts(): MerchantAccount[] { return Array.from(this.accounts.values()); }
  registeredAccountIds(): Set<string> { return new Set(this.accounts.keys()); }

  /** tinVerified comes from ITaxAuthority. Virtual merchants also need the stricter review to pass. */
  authorize(tinVerified: boolean, virtualReviewPassed = false): void {
    if (!tinVerified) { this.authStatus = "REJECTED"; return; }
    if (this.kind === "VIRTUAL" && !virtualReviewPassed) { this.authStatus = "PENDING"; return; }
    this.authStatus = "AUTHORIZED";
  }
  canSell(): boolean { return this.authStatus === "AUTHORIZED" && this.accounts.size > 0; }
}
