import test from "node:test";
import assert from "node:assert/strict";
import { DeliveryOrder, DeliveryStatus } from "./delivery-order";
import { CodeService, InMemoryNonceStore } from "./codes";
import { ItemPhoto } from "./item-photo";
import { TrackingSession } from "./tracking";

const home = { lat: 9.03, lng: 38.74 }, far = { lat: 9.1, lng: 38.9 };
const fees = { itemTotal: 300, deliveryFee: 50, serviceFee: 10 };
const mk = () => ({ o: new DeliveryOrder("cust", "merch", fees, { name: "Coffee beans", weightKg: 1 }, { area: "Bole", address: "Bole Road, Abebe Coffee" }, { area: "Bole Atlas", address: "House 14", phone: "+251911000118" }, home), codes: new CodeService("s", new InMemoryNonceStore()) });
const photo = () => new ItemPhoto("photo-1", "A-27", "courier");
function toTransit() { const x = mk(); x.o.reserve({ reserveId: "R1", payerId: "cust", amount: 360 }); x.o.accept("MERCHANT"); x.o.assign("courier");
  const pickup = x.o.preparePickup("courier", photo(), x.codes); assert.equal(x.o.dispatch(pickup, "merch", x.codes).ok, true); x.o.startTransit("courier"); return x; }

test("the reserve must match item price plus fees and belong to the customer", () => {
  const { o } = mk();
  assert.throws(() => o.reserve({ reserveId: "R", payerId: "cust", amount: 300 }), /must equal/);
  assert.throws(() => o.reserve({ reserveId: "R", payerId: "other", amount: 360 }));
});
test("the portal shows areas only, and only after the merchant accepts", () => {
  const { o } = mk(); assert.equal(o.portalView(), undefined);
  o.reserve({ reserveId: "R", payerId: "cust", amount: 360 }); assert.equal(o.portalView(), undefined);
  o.accept("MERCHANT"); const v = o.portalView()!;
  assert.equal(v.pickupArea, "Bole"); assert.equal(JSON.stringify(v).includes("House 14"), false); assert.equal(JSON.stringify(v).includes("+251"), false);
  assert.throws(() => o.accept("COURIER"));
});
test("the courier sees the full drop-off address only after dispatch, and other couriers see nothing", () => {
  const { o, codes } = mk(); o.reserve({ reserveId: "R", payerId: "cust", amount: 360 }); o.accept("MERCHANT"); o.assign("courier");
  assert.equal(o.courierView("courier").dropoff.address, "Shown after dispatch");
  assert.throws(() => o.courierView("someone-else"));
  const t = o.preparePickup("courier", photo(), codes); o.dispatch(t, "merch", codes);
  assert.equal(o.courierView("courier").dropoff.address, "House 14");
});
test("pickup needs a photo, a valid item ID and the assigned courier", () => {
  assert.throws(() => new ItemPhoto("", "A-27", "c")); assert.throws(() => new ItemPhoto("p", "bad id!", "c")); assert.throws(() => new ItemPhoto("p", "", "c"));
  const { o, codes } = mk(); o.reserve({ reserveId: "R", payerId: "cust", amount: 360 }); o.accept("MERCHANT"); o.assign("courier");
  assert.throws(() => o.preparePickup("intruder", photo(), codes));
});
test("only the order's merchant can dispatch, with a code for this order, once", () => {
  const { o, codes } = mk(); o.reserve({ reserveId: "R", payerId: "cust", amount: 360 }); o.accept("MERCHANT"); o.assign("courier");
  const t = o.preparePickup("courier", photo(), codes);
  assert.equal(o.dispatch(t, "other-merchant", codes).ok, false); assert.equal(o.status, DeliveryStatus.PICKUP_PREPARED);
  const other = mk(); other.o.reserve({ reserveId: "R", payerId: "cust", amount: 360 }); other.o.accept("MERCHANT"); other.o.assign("courier");
  const t2 = other.o.preparePickup("courier", photo(), other.codes);
  assert.equal(o.dispatch(t2, "merch", codes).ok, false);
  const r = o.dispatch(t, "merch", codes); assert.equal(r.ok, true); assert.equal(r.ok && r.event.itemId, "A-27");
});
test("handover works in both directions, and the other side must be the one scanning", () => {
  const a = toTransit(); const c1 = a.o.issueHandoverCode({ role: "COURIER", id: "courier" }, a.codes);
  assert.equal(a.o.startHandover(c1, { role: "COURIER", id: "courier" }, home, a.codes).ok, false);
  assert.equal(a.o.startHandover(c1, { role: "CUSTOMER", id: "stranger" }, home, a.codes).ok, false);
  assert.equal(a.o.startHandover(c1, { role: "CUSTOMER", id: "cust" }, home, a.codes).ok, true);
  const b = toTransit(); const c2 = b.o.issueHandoverCode({ role: "CUSTOMER", id: "cust" }, b.codes);
  assert.equal(b.o.startHandover(c2, { role: "CUSTOMER", id: "cust" }, home, b.codes).ok, false);
  assert.equal(b.o.startHandover(c2, { role: "COURIER", id: "courier" }, home, b.codes).ok, true);
  assert.throws(() => b.o.issueHandoverCode({ role: "CUSTOMER", id: "cust" }, b.codes));
});
test("a scan from the wrong place fails and does not burn the code; a used code cannot be reused", () => {
  const { o, codes } = toTransit(); const c = o.issueHandoverCode({ role: "COURIER", id: "courier" }, codes);
  assert.equal(o.startHandover(c, { role: "CUSTOMER", id: "cust" }, far, codes).ok, false);
  assert.equal(o.startHandover(c, { role: "CUSTOMER", id: "cust" }, home, codes).ok, true);
  assert.equal(o.status, DeliveryStatus.HANDOVER_STARTED);
  assert.equal(o.startHandover(c, { role: "CUSTOMER", id: "cust" }, home, codes).ok, false);
});
test("an expired handover code is rejected", () => {
  const { o, codes } = toTransit(); const now = new Date(); const c = o.issueHandoverCode({ role: "COURIER", id: "courier" }, codes, now);
  const r = o.startHandover(c, { role: "CUSTOMER", id: "cust" }, home, codes, new Date(now.getTime() + 16 * 60000)); assert.equal(r.ok === false && r.reason, "EXPIRED");
});
test("scanning never pays: only the customer's approval does, and it settles to all parties", () => {
  const { o, codes } = toTransit(); const c = o.issueHandoverCode({ role: "COURIER", id: "courier" }, codes);
  o.startHandover(c, { role: "CUSTOMER", id: "cust" }, home, codes);
  assert.throws(() => o.settle("m", "c", "p")); assert.throws(() => o.approve("courier"));
  o.approve("cust"); const s = o.settle("m-acc", "c-acc", "p-acc");
  assert.equal(s.reserveId, "R1"); assert.equal(s.splits.reduce((t, x) => t + x.amount, 0), o.reserveAmount); assert.equal(o.status, DeliveryStatus.SETTLED);
});
test("a reported problem keeps the order from settling", () => {
  const { o, codes } = toTransit(); const c = o.issueHandoverCode({ role: "COURIER", id: "courier" }, codes);
  o.startHandover(c, { role: "CUSTOMER", id: "cust" }, home, codes); o.dispute("cust");
  assert.equal(o.status, DeliveryStatus.DISPUTED); assert.throws(() => o.settle("m", "c", "p"));
});
test("cancellation: free before accept, merchant approval after; decline releases the reserve", () => {
  const a = mk(); a.o.reserve({ reserveId: "R9", payerId: "cust", amount: 360 }); assert.equal(a.o.cancelByCustomer(), "R9"); assert.equal(a.o.status, DeliveryStatus.CANCELLED);
  const d = mk(); d.o.reserve({ reserveId: "R8", payerId: "cust", amount: 360 }); assert.equal(d.o.decline("MERCHANT"), "R8");
  const b = toTransit(); assert.throws(() => b.o.cancelByCustomer());
  b.o.requestCancel("cust"); assert.throws(() => b.o.approveCancel("CUSTOMER")); assert.equal(b.o.approveCancel("MERCHANT"), "R1");
});
test("tracking is visible only to the merchant and customer, only while active", () => {
  const t = new TrackingSession("o1", "merch", "cust", "courier");
  t.update("courier", home, 9); assert.equal(t.latest("cust")?.etaMinutes, 9); assert.equal(t.latest("merch")?.etaMinutes, 9);
  assert.throws(() => t.latest("stranger")); assert.throws(() => t.update("someone", home, 5));
  t.stop(); assert.equal(t.canView("cust"), false); assert.throws(() => t.update("courier", home, 1));
});
