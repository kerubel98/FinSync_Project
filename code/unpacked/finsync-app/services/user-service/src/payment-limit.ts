export interface LimitCheck { ok: boolean; reason?: string }

/**
 * PaymentLimit (SRP): limits a payer sets on their own payments.
 * MUST be enforced server-side at payment time. An app-side check alone can be bypassed.
 */
export class PaymentLimit {
  constructor(readonly userId: string, public perPayment?: number, public perDay?: number, public perMerchantPerDay?: number) {}

  check(amount: number, spentToday: number, spentToMerchantToday: number): LimitCheck {
    if (amount <= 0) return { ok: false, reason: "Amount must be positive" };
    if (this.perPayment !== undefined && amount > this.perPayment) return { ok: false, reason: "Over your per-payment limit" };
    if (this.perDay !== undefined && spentToday + amount > this.perDay) return { ok: false, reason: "Over your daily limit" };
    if (this.perMerchantPerDay !== undefined && spentToMerchantToday + amount > this.perMerchantPerDay)
      return { ok: false, reason: "Over your limit for this merchant today" };
    return { ok: true };
  }
}
