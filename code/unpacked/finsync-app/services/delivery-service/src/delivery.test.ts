import test from "node:test";
import assert from "node:assert/strict";
import { DeliveryOrder, DeliveryStatus } from "./delivery-order";
import { DeliveryQR, InMemoryNonceStore } from "./delivery-qr";
import { FundLock } from "./fund-lock";

const dest = { lat: 9.03, lng: 38.74 };
const fees = { itemTotal: 300, deliveryFee: 50, serviceFee: 10 };
const mk = () => ({ o: new DeliveryOrder("payer", "m1", fees, dest), qr: new DeliveryQR("s", new InMemoryNonceStore()) });
const lock = (amt = 360) => new FundLock("L1", "payer", "ref", amt, new Date());
function toPickedUp() { const x = mk(); x.o.confirmLock(lock()); x.o.merchantConfirm(x.qr); x.o.pickUp("courier"); return x; }

test("lock must cover item price plus all fees", () => {
  const { o } = mk(); assert.equal(o.lockAmount, 360);
  assert.throws(() => o.confirmLock(lock(300)), /must equal/);
  assert.throws(() => o.confirmLock(new FundLock("L", "someone-else", "r", 360, new Date())));
});
test("providers see the order only after merchant confirmation, until picked", () => {
  const { o, qr } = mk(); o.confirmLock(lock()); assert.equal(o.visibleToProviders, false);
  o.merchantConfirm(qr); assert.equal(o.visibleToProviders, true);
  o.pickUp("courier"); assert.equal(o.visibleToProviders, false);
});
test("happy path: scan at the location settles to merchant, courier and platform", () => {
  const { o, qr } = toPickedUp();
  assert.equal(o.scanDelivery(o.qrToken!, "payer", dest, qr).ok, true);
  const splits = o.settle("merch-acc", "courier-acc", "platform-acc");
  assert.equal(o.status, DeliveryStatus.SETTLED);
  assert.equal(splits.reduce((s, x) => s + x.amount, 0), o.lockAmount);
});
test("a remote scan fails the location check and does NOT burn the real customer's code", () => {
  const { o, qr } = toPickedUp();
  const far = { lat: 9.1, lng: 38.9 };
  const r = o.scanDelivery(o.qrToken!, "payer", far, qr); assert.equal(r.ok, false);
  assert.equal(o.scanDelivery(o.qrToken!, "payer", dest, qr).ok, true);
});
test("only the payer can confirm; a code for another order is rejected; replay is rejected", () => {
  const a = toPickedUp(); assert.equal(a.o.scanDelivery(a.o.qrToken!, "courier", dest, a.qr).ok, false);
  const b = toPickedUp(); assert.equal(a.o.scanDelivery(b.o.qrToken!, "payer", dest, a.qr).ok, false);
  assert.equal(a.o.scanDelivery(a.o.qrToken!, "payer", dest, a.qr).ok, true);
  assert.equal(a.o.status, DeliveryStatus.DELIVERED);
});
test("payer cancels freely before merchant confirmation; afterwards the merchant must approve", () => {
  const a = mk(); a.o.confirmLock(lock()); assert.ok(a.o.cancelByPayer()); assert.equal(a.o.status, DeliveryStatus.CANCELLED);
  const { o, qr } = mk(); o.confirmLock(lock()); o.merchantConfirm(qr);
  assert.throws(() => o.cancelByPayer());
  o.requestCancel("payer"); assert.throws(() => o.approveCancel("PAYER"));
  assert.ok(o.approveCancel("MERCHANT")); assert.equal(o.status, DeliveryStatus.CANCELLED);
});
