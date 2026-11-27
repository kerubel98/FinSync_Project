import test from "node:test";
import assert from "node:assert/strict";
import { QRTokenService, InMemoryNonceStore } from "./qr-token";
import { PaymentRequest, PaymentStatus, IPriceSource } from "./payment-request";

const prices: IPriceSource = { lookup: (m, i) => m === "m1" && i === "coffee" ? { name: "Coffee", price: 150 } : m === "m1" && i === "tea" ? { name: "Tea", price: 50 } : undefined };
const base = { merchantId: "m1", destinationAccountId: "acc1", registeredAccountIds: new Set(["acc1"]), prices };
const cart = (extra = {}) => PaymentRequest.create({ ...base, createdBy: { role: "CASHIER", id: "c1" }, mode: "CART", items: [{ itemId: "coffee", qty: 2 }, { itemId: "tea", qty: 1 }], ...extra });
const svc = () => new QRTokenService("secret", new InMemoryNonceStore());

test("total is computed from inventory prices, never supplied by the caller", () => { assert.equal(cart().total, 350); });
test("destination must be a registered merchant account", () => {
  assert.throws(() => cart({ destinationAccountId: "cashier-own-account" }), /registered merchant account/);
});
test("items outside the merchant inventory or bad quantities are rejected", () => {
  assert.throws(() => cart({ items: [{ itemId: "ghost", qty: 1 }] }));
  assert.throws(() => cart({ items: [{ itemId: "tea", qty: 0 }] }));
});
test("retail cart: approval path, then pay and settle", () => {
  const p = cart(); const q = svc().issuePaymentToken(p.paymentId, "m1", 120);
  assert.throws(() => p.issueWithoutApproval(q, true));
  p.submitForApproval();
  assert.throws(() => p.approve("CASHIER", q), /Only the merchant/);
  p.approve("MERCHANT", q); p.markPaid("payer", { kind: "BANK", bankAccountId: "bank1" }); p.markSettled();
  assert.equal(p.status, PaymentStatus.SETTLED);
});
test("restaurant: merchant assigns, only the assigned waiter collects, cancel needs the merchant", () => {
  const p = PaymentRequest.create({ ...base, createdBy: { role: "MERCHANT", id: "m1" }, mode: "ASSIGNED", items: [{ itemId: "coffee", qty: 1 }] });
  assert.throws(() => p.assignTo("w1", "CASHIER"));
  p.assignTo("w1", "MERCHANT");
  const q = svc().issuePaymentToken(p.paymentId, "m1", 120);
  assert.throws(() => p.issueFromAssigned("w2", q));
  p.issueFromAssigned("w1", q);
  p.requestCancel("w1"); assert.throws(() => p.approveCancel("CASHIER"));
  p.approveCancel("MERCHANT"); assert.equal(p.status, PaymentStatus.CANCELLED);
});
test("illegal transitions throw", () => { const p = cart(); assert.throws(() => p.markSettled()); });
test("expired code cannot be paid", () => {
  const p = cart(); const now = new Date();
  const q = svc().issuePaymentToken(p.paymentId, "m1", 60, now);
  p.issueWithoutApproval(q, false);
  assert.throws(() => p.markPaid("payer", { kind: "BALANCE" }, new Date(now.getTime() + 61000)), /expired/);
  assert.equal(p.status, PaymentStatus.EXPIRED);
});
test("QR: valid once, replay rejected, tamper rejected, expiry rejected", () => {
  const s = svc(); const now = new Date(); const { token } = s.issuePaymentToken("p1", "m1", 60, now);
  assert.equal(s.validate(token, now).valid, true);
  const r = s.validate(token, now); assert.equal(r.valid === false && r.reason, "REPLAYED");
  const t2 = s.issuePaymentToken("p2", "m1", 60, now).token;
  const [body, sig] = t2.split("."); const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, "base64url").toString()), mid: "evil" })).toString("base64url");
  const bad = s.validate(`${forged}.${sig}`, now); assert.equal(bad.valid === false && bad.reason, "BAD_SIGNATURE");
  const t3 = s.issuePaymentToken("p3", "m1", 60, now).token;
  const late = s.validate(t3, new Date(now.getTime() + 61000)); assert.equal(late.valid === false && late.reason, "EXPIRED");
});
test("item QR carries only a reference and can be scanned repeatedly", () => {
  const s = svc(); const t = s.issueItemToken("coffee", "m1");
  assert.equal(s.validate(t).valid, true); assert.equal(s.validate(t).valid, true);
  assert.equal(Buffer.from(t.split(".")[0], "base64url").toString().includes("price"), false);
});
test("a payment can be paid from the balance or from a bank, and records which", () => {
  const a = cart(); a.issueWithoutApproval(svc().issuePaymentToken(a.paymentId, "m1", 120), false); a.markPaid("payer", { kind: "BALANCE" });
  assert.deepEqual(a.paidBy?.source, { kind: "BALANCE" });
  const b = cart(); b.issueWithoutApproval(svc().issuePaymentToken(b.paymentId, "m1", 120), false); b.markPaid("payer", { kind: "BANK", bankAccountId: "x" });
  assert.deepEqual(b.paidBy?.source, { kind: "BANK", bankAccountId: "x" });
});
