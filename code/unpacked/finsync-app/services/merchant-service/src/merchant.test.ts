import test from "node:test";
import assert from "node:assert/strict";
import { Merchant, MerchantAccount } from "./merchant";
import { Cashier, CashierEligibility } from "./cashier";
import { GovernancePolicy, ApprovalRule, QrExpiryRule } from "./governance-policy";
import { Inventory, InventoryItem, DiscountOffer } from "./inventory";

test("merchant can sell only when authorized and has an account; virtual needs extra review", () => {
  const m = new Merchant("u1", "TIN1", "VIRTUAL"); m.addAccount(new MerchantAccount("a1", "CBE", "****1234"));
  m.authorize(true, false); assert.equal(m.canSell(), false);
  m.authorize(true, true); assert.equal(m.canSell(), true);
  const bad = new Merchant("u2", "TIN2", "PHYSICAL"); bad.authorize(false); assert.equal(bad.authStatus, "REJECTED");
});
test("cashier with an unrelated business is blocked; same merchant is allowed", async () => {
  const m = new Merchant("owner", "TIN-A", "PHYSICAL");
  const lookup = { businessesOwnedBy: async (u: string) => u === "fraud" ? [{ merchantId: "other", tin: "TIN-B" }] : u === "family" ? [{ merchantId: m.merchantId, tin: "TIN-A" }] : [] };
  const e = new CashierEligibility(lookup);
  assert.equal((await e.check("fraud", m)).eligible, false);
  assert.equal((await e.check("family", m)).eligible, true);
  assert.equal((await e.check("plain", m)).eligible, true);
  assert.equal(e.mayRegisterBusiness(1).allowed, false);
  assert.ok(new Cashier("u", m.merchantId).cashierId);
});
test("strict requires approval for cashier payments; loose does not below threshold", () => {
  const ctx = { actor: "CASHIER" as const, action: "ISSUE_PAYMENT" as const, amount: 300 };
  assert.equal(GovernancePolicy.strict().evaluate(ctx).requiresApproval, true);
  assert.equal(GovernancePolicy.loose().evaluate(ctx).requiresApproval, false);
  assert.equal(GovernancePolicy.strict().evaluate({ ...ctx, amount: 9000 }).allowed, false);
  assert.equal(GovernancePolicy.strict().evaluate({ actor: "CASHIER", action: "OFFER_DISCOUNT", amount: 0 }).allowed, false);
});
test("governance changes are audited and QR expiry is bounded", () => {
  const p = GovernancePolicy.strict();
  p.change(new ApprovalRule(500), "owner-1");
  assert.equal(p.audit.length, 1); assert.equal(p.audit[0].by, "owner-1");
  assert.equal(p.evaluate({ actor: "CASHIER", action: "ISSUE_PAYMENT", amount: 400 }).requiresApproval, false);
  assert.throws(() => new QrExpiryRule(5)); assert.throws(() => new QrExpiryRule(99999));
  assert.equal(p.qrTtlSeconds(), 120);
});
test("price comes from inventory and changes without reprinting; discounts are per buyer and expire", () => {
  const inv = new Inventory(); const item = new InventoryItem("i1", "m1", "Coffee", 150, 10, ["p.jpg"]); inv.add(item);
  assert.equal(inv.lookup("m1", "i1")?.price, 150);
  item.setPrice(180, "owner"); assert.equal(inv.lookup("m1", "i1")?.price, 180); assert.equal(item.priceHistory.length, 1);
  assert.equal(inv.lookup("other", "i1"), undefined);
  const d = new DiscountOffer("i1", "buyer", 160, new Date(Date.now() + 1000), "owner");
  assert.equal(d.isValidFor("buyer"), true); assert.equal(d.isValidFor("someone"), false);
  assert.equal(d.isValidFor("buyer", new Date(Date.now() + 5000)), false);
});
