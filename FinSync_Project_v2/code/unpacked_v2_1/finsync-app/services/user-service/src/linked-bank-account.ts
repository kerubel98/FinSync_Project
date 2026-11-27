import { randomUUID } from "crypto";

export enum BankApproval { PENDING = "PENDING", APPROVED = "APPROVED", REVOKED = "REVOKED" }

/**
 * LinkedBankAccount (SRP): a payer's bank account, usable only after the BANK approves it.
 * The full account number is never retained here: only a masked form and the opaque
 * reference the switch/bank issued for it.
 */
export class LinkedBankAccount {
  readonly accountId = randomUUID();
  readonly maskedNumber: string;
  private approval: BankApproval = BankApproval.PENDING;

  constructor(readonly userId: string, readonly bankCode: string, readonly bankReference: string, accountNumber: string) {
    this.maskedNumber = LinkedBankAccount.mask(accountNumber);
  }
  static mask(accountNumber: string): string {
    const d = accountNumber.replace(/\s/g, "");
    return "*".repeat(Math.max(0, d.length - 4)) + d.slice(-4);
  }
  get status(): BankApproval { return this.approval; }
  approve(): void { if (this.approval === BankApproval.REVOKED) throw new Error("Revoked accounts cannot be re-approved; link again"); this.approval = BankApproval.APPROVED; }
  revoke(): void { this.approval = BankApproval.REVOKED; }
  isUsable(): boolean { return this.approval === BankApproval.APPROVED; }
}
