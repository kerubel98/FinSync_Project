export interface GovernanceContext { actor: "CASHIER" | "MERCHANT"; action: "CREATE_CART" | "ISSUE_PAYMENT" | "OFFER_DISCOUNT"; amount: number }
export interface RuleResult { allowed: boolean; requiresApproval: boolean; reason?: string }
export interface IGovernanceRule { readonly id: string; evaluate(ctx: GovernanceContext): RuleResult }
export interface AuditEntry { at: Date; by: string; ruleId: string; before: string; after: string }

const ok: RuleResult = { allowed: true, requiresApproval: false };

export class CartCreationRule implements IGovernanceRule {
  readonly id = "cart-creation";
  constructor(readonly enabled: boolean) {}
  evaluate(c: GovernanceContext): RuleResult {
    return c.actor === "CASHIER" && c.action === "CREATE_CART" && !this.enabled ? { allowed: false, requiresApproval: false, reason: "Cashiers may not create carts" } : ok;
  }
}
export class ApprovalRule implements IGovernanceRule {
  readonly id = "approval";
  /** Payments above this amount need merchant approval. 0 means every cashier payment. */
  constructor(readonly threshold: number) {}
  evaluate(c: GovernanceContext): RuleResult {
    return c.actor === "CASHIER" && c.action === "ISSUE_PAYMENT" && c.amount > this.threshold ? { allowed: true, requiresApproval: true } : ok;
  }
}
export class DiscountRule implements IGovernanceRule {
  readonly id = "discount";
  constructor(readonly cashierMayOffer: boolean) {}
  evaluate(c: GovernanceContext): RuleResult {
    return c.actor === "CASHIER" && c.action === "OFFER_DISCOUNT" && !this.cashierMayOffer ? { allowed: false, requiresApproval: false, reason: "Only the merchant can approve discounts" } : ok;
  }
}
export class CashierLimitRule implements IGovernanceRule {
  readonly id = "cashier-limit";
  constructor(readonly maxPayment: number) {}
  evaluate(c: GovernanceContext): RuleResult {
    return c.actor === "CASHIER" && c.action !== "OFFER_DISCOUNT" && c.amount > this.maxPayment ? { allowed: false, requiresApproval: false, reason: "Over the cashier payment limit" } : ok;
  }
}
export class QrExpiryRule implements IGovernanceRule {
  readonly id = "qr-expiry";
  static readonly MIN = 30; static readonly MAX = 900;
  constructor(readonly ttlSeconds: number) {
    if (ttlSeconds < QrExpiryRule.MIN || ttlSeconds > QrExpiryRule.MAX) throw new Error(`QR expiry must be ${QrExpiryRule.MIN}-${QrExpiryRule.MAX} seconds`);
  }
  evaluate(): RuleResult { return ok; }
}

/**
 * GovernancePolicy (OCP): merchants tune rules; new rules are new classes and the policy never changes.
 * Strict is the default. Fixed rules (money only to registered accounts, cashier never a beneficiary)
 * are NOT rules here: they live in PaymentRequest and cannot be configured away.
 */
export class GovernancePolicy {
  private rules = new Map<string, IGovernanceRule>();
  readonly audit: AuditEntry[] = [];

  constructor(rules: IGovernanceRule[]) { rules.forEach((r) => this.rules.set(r.id, r)); }

  getRules(): IGovernanceRule[] { return Array.from(this.rules.values()); }

  static strict(): GovernancePolicy {
    return new GovernancePolicy([new CartCreationRule(true), new ApprovalRule(0), new DiscountRule(false), new CashierLimitRule(5000), new QrExpiryRule(120)]);
  }
  static loose(): GovernancePolicy {
    return new GovernancePolicy([new CartCreationRule(true), new ApprovalRule(10000), new DiscountRule(true), new CashierLimitRule(50000), new QrExpiryRule(600)]);
  }

  evaluate(ctx: GovernanceContext): RuleResult {
    let requiresApproval = false;
    for (const r of this.rules.values()) {
      const res = r.evaluate(ctx);
      if (!res.allowed) return res;
      requiresApproval = requiresApproval || res.requiresApproval;
    }
    return { allowed: true, requiresApproval };
  }
  qrTtlSeconds(): number { return (this.rules.get("qr-expiry") as QrExpiryRule).ttlSeconds; }

  /** Every change is audited. */
  change(rule: IGovernanceRule, changedBy: string): void {
    const before = this.rules.get(rule.id);
    this.audit.push({ at: new Date(), by: changedBy, ruleId: rule.id, before: JSON.stringify(before ?? null), after: JSON.stringify(rule) });
    this.rules.set(rule.id, rule);
  }
}
