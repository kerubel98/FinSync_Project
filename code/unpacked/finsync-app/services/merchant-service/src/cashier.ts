import { randomUUID } from "crypto";
import { Merchant } from "./merchant";

export interface OwnedBusiness { merchantId: string; tin: string }
/** Must be answered across the WHOLE platform, not just one merchant. */
export interface IOwnershipLookup { businessesOwnedBy(userId: string): Promise<OwnedBusiness[]> }

/** Cashier (SRP): a user's role under ONE merchant. Never holds a settlement account of their own. */
export class Cashier {
  readonly cashierId: string;
  active = true;
  constructor(readonly userId: string, readonly merchantId: string, cashierId?: string) {
    this.cashierId = cashierId ?? randomUUID();
  }
}

export class CashierEligibility {
  constructor(private readonly lookup: IOwnershipLookup) {}

  /** Blocks anyone who owns a business or account unrelated to this merchant (stops fake-business collection). */
  async check(userId: string, merchant: Merchant): Promise<{ eligible: boolean; reason?: string }> {
    const owned = await this.lookup.businessesOwnedBy(userId);
    const foreign = owned.filter((b) => b.merchantId !== merchant.merchantId && b.tin !== merchant.tin);
    if (foreign.length > 0) return { eligible: false, reason: "User owns a business unrelated to this merchant" };
    return { eligible: true };
  }

  /** The reverse rule: an active cashier cannot open a separate business. */
  mayRegisterBusiness(activeCashierships: number): { allowed: boolean; reason?: string } {
    return activeCashierships > 0 ? { allowed: false, reason: "Active cashiers cannot register a separate business" } : { allowed: true };
  }
}
