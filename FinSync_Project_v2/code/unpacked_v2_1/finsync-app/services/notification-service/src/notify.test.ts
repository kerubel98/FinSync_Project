import test from "node:test";
import assert from "node:assert/strict";
import { DeliveryNotifications, InMemoryNotifier } from "./inotifier";

test("dispatch tells the customer, and only the customer", async () => {
  const n = new InMemoryNotifier(); const d = new DeliveryNotifications(n);
  await d.onDispatched({ orderId: "o1", customerId: "cust", courierName: "Samuel", at: new Date() });
  assert.equal(n.sent.length, 1); assert.equal(n.sent[0].userId, "cust"); assert.equal(n.sent[0].kind, "DISPATCHED");
  await d.onHandoverStarted({ orderId: "o1", customerId: "cust", at: new Date() });
  assert.equal(n.sent[1].kind, "HANDOVER_STARTED");
});
