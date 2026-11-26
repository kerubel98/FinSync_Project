import test from "node:test";
import assert from "node:assert/strict";
import { EthSwitchGateway } from "./ethswitch-gateway";

test("EthSwitchGateway (Simulated Sandbox) - Account verification", async () => {
  const gw = new EthSwitchGateway({ mode: "SIMULATED_SANDBOX" });
  const okStatus = await gw.requestAccountApproval("user-1", "CBE", "cbe-valid-ref");
  assert.equal(okStatus, "APPROVED");

  const rejStatus = await gw.requestAccountApproval("user-2", "DASHEN", "REJECT-ref");
  assert.equal(rejStatus, "REJECTED");
});

test("EthSwitchGateway (Simulated Sandbox) - Push payment", async () => {
  const gw = new EthSwitchGateway({ mode: "SIMULATED_SANDBOX" });
  gw.fundAccount("payer-acc", 500);

  const res = await gw.pay("payer-acc", "merchant-acc", 150, "order-001");
  assert.equal(res.ok, true);
  assert.equal(gw.balanceOf("payer-acc"), 350);
  assert.equal(gw.balanceOf("merchant-acc"), 150);

  // Insufficient funds
  const failRes = await gw.pay("payer-acc", "merchant-acc", 400, "order-002");
  assert.equal(failRes.ok, false);
  assert.match(failRes.reason ?? "", /Insufficient balance/);
});

test("EthSwitchGateway (Simulated Sandbox) - Native Lock & Split Settlement", async () => {
  const gw = new EthSwitchGateway({ mode: "SIMULATED_SANDBOX", splitStrategy: "NATIVE" });
  gw.fundAccount("payer-cbe", 1000);

  const lockRes = await gw.lockFunds("payer-cbe", 450, new Date(Date.now() + 60000), "delivery-order-1");
  assert.equal(lockRes.status, "LOCKED");
  assert.equal(gw.balanceOf("payer-cbe"), 550);

  const settleRes = await gw.settleLock(lockRes.lockId, [
    { recipientAccountId: "merchant-cbe", amount: 350, purpose: "item" },
    { recipientAccountId: "courier-dashen", amount: 70, purpose: "delivery" },
    { recipientAccountId: "platform-awash", amount: 30, purpose: "service_fee" }
  ]);

  assert.equal(settleRes.ok, true);
  assert.match(settleRes.railRef ?? "", /native-split-settled/);
  assert.equal(gw.balanceOf("merchant-cbe"), 350);
  assert.equal(gw.balanceOf("courier-dashen"), 70);
  assert.equal(gw.balanceOf("platform-awash"), 30);
});

test("EthSwitchGateway (Simulated Sandbox) - Clearing Pool Fallback Strategy", async () => {
  const gw = new EthSwitchGateway({
    mode: "SIMULATED_SANDBOX",
    splitStrategy: "CLEARING_POOL_FALLBACK",
    clearingPoolAccountId: "ETHSWITCH_CLEARING_POOL"
  });
  gw.fundAccount("payer-acc", 1000);

  const lockRes = await gw.lockFunds("payer-acc", 500, new Date(Date.now() + 60000), "order-pool-1");
  assert.equal(lockRes.status, "LOCKED");

  const settleRes = await gw.settleLock(lockRes.lockId, [
    { recipientAccountId: "merchant-acc", amount: 420, purpose: "item" },
    { recipientAccountId: "courier-acc", amount: 50, purpose: "delivery" },
    { recipientAccountId: "platform-acc", amount: 30, purpose: "fee" }
  ]);

  assert.equal(settleRes.ok, true);
  assert.match(settleRes.railRef ?? "", /clearing-pool-settled/);
  assert.equal(gw.balanceOf("merchant-acc"), 420);
  assert.equal(gw.balanceOf("courier-acc"), 50);
  assert.equal(gw.balanceOf("platform-acc"), 30);
  assert.equal(gw.balanceOf("ETHSWITCH_CLEARING_POOL"), 0); // Omnibus pool must net to zero!
});

test("EthSwitchGateway (Simulated Sandbox) - Release Lock restores payer funds", async () => {
  const gw = new EthSwitchGateway({ mode: "SIMULATED_SANDBOX" });
  gw.fundAccount("payer-acc", 800);

  const lockRes = await gw.lockFunds("payer-acc", 300, new Date(), "order-release");
  assert.equal(gw.balanceOf("payer-acc"), 500);

  await gw.releaseLock(lockRes.lockId);
  assert.equal(gw.balanceOf("payer-acc"), 800);
});
