import test from "node:test";
import assert from "node:assert/strict";
import { Journal } from "./journal";
import { PaymentPosting } from "./payment-posting";
import { EndOfDayClose } from "./end-of-day-close";
import { ReconciliationService } from "./reconciliation.service";

test("unbalanced, negative and single-line entries are rejected", () => {
  const j = new Journal("m", "MERCHANT");
  assert.throws(() => j.post("x", [{ account: "A", debit: 10 }, { account: "B", credit: 9 }]), /not balanced/);
  assert.throws(() => j.post("x", [{ account: "A", debit: 10 }]));
  assert.throws(() => j.post("x", [{ account: "A", debit: -5 }, { account: "B", credit: -5 }]));
});
test("restaurant flow: assign, settle; both books reconcile and net to zero", () => {
  const m = new Journal("m", "MERCHANT"), w = new Journal("w", "CASHIER");
  PaymentPosting.onAssigned(m, w, "p1", 350);
  assert.equal(m.balance("RECEIVABLE"), 350); assert.equal(w.balance("PENDING_COLLECTION"), 350);
  PaymentPosting.onSettled(m, w, "p1", 350);
  assert.equal(m.balance("RECEIVABLE"), 0); assert.equal(m.balance("BANK"), 350); assert.equal(m.balance("SALES"), -350);
  assert.equal(w.balance("PENDING_COLLECTION"), 0); assert.equal(w.balance("DUE_TO_MERCHANT"), 0);
});
test("cancellation reverses both sides", () => {
  const m = new Journal("m", "MERCHANT"), w = new Journal("w", "CASHIER");
  PaymentPosting.onAssigned(m, w, "p1", 100); PaymentPosting.onCancelled(m, w, "p1", 100);
  assert.equal(m.balance("RECEIVABLE"), 0); assert.equal(m.balance("SALES"), 0); assert.equal(w.balance("PENDING_COLLECTION"), 0);
});
test("end of day: open items must be carried over to close; mismatch blocks close", () => {
  const m = new Journal("m", "MERCHANT"), w = new Journal("w", "CASHIER");
  PaymentPosting.onAssigned(m, w, "p1", 200); PaymentPosting.onSettled(m, w, "p1", 200);
  PaymentPosting.onAssigned(m, w, "p2", 80);
  const items = [{ paymentId: "p1", amount: 200, status: "SETTLED" as const }, { paymentId: "p2", amount: 80, status: "PENDING" as const }];
  const r = EndOfDayClose.run(w, items);
  assert.equal(r.balanced, true); assert.equal(r.settledTotal, 200); assert.equal(r.canClose, false);
  assert.equal(EndOfDayClose.run(w, items, { carryOverOpen: true }).canClose, true);
  assert.equal(EndOfDayClose.run(w, [items[0]]).balanced, false);
});
test("reconciliation flags missing and mismatched settlement lines", () => {
  const m = new Journal("m", "MERCHANT");
  PaymentPosting.onAssigned(m, undefined, "p1", 100); PaymentPosting.onSettled(m, undefined, "p1", 100);
  PaymentPosting.onAssigned(m, undefined, "p2", 50); PaymentPosting.onSettled(m, undefined, "p2", 50);
  const d = new ReconciliationService().compare([{ paymentId: "p1", amount: 100 }, { paymentId: "p2", amount: 45 }, { paymentId: "p3", amount: 10 }], m);
  assert.equal(d.length, 2);
  assert.ok(d.find((x) => x.paymentId === "p2" && x.reason === "Amount mismatch"));
  assert.ok(d.find((x) => x.paymentId === "p3"));
});
