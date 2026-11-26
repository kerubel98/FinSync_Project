import test from "node:test";
import assert from "node:assert/strict";
import { LiveRedisNonceStore } from "./live-redis-nonce";
import { PostgresPaymentRepository } from "./postgres-payment.repository";
import { PaymentRequest } from "./payment-request";

test("LiveRedisNonceStore - Connects to Docker Redis (6379) and blocks replays", async () => {
  const nonceStore = new LiveRedisNonceStore();
  const testNonce = `test-nonce-${Date.now()}`;

  try {
    // 1st consumption should succeed
    const firstAttempt = await nonceStore.consumeAsync(testNonce, 60);
    assert.equal(firstAttempt, true);

    // 2nd consumption of same nonce must fail (Replay prevention)
    const secondAttempt = await nonceStore.consumeAsync(testNonce, 60);
    assert.equal(secondAttempt, false);
  } finally {
    await nonceStore.disconnect();
  }
});

test("PostgresPaymentRepository - Persists and reads PaymentRequest in Docker PostgreSQL (5433)", async () => {
  const repo = new PostgresPaymentRepository();
  const merchantId = "11111111-1111-1111-1111-111111111111";
  const ownerUserId = "22222222-2222-2222-2222-222222222222";
  const destinationAccountId = "cbe-settlement-acc-99";

  try {
    // Setup FK merchant dependency
    await repo.ensureMerchantWithAccount(merchantId, ownerUserId, "TIN-987654321", destinationAccountId);

    const pr = PaymentRequest.create({
      merchantId,
      destinationAccountId,
      registeredAccountIds: new Set([destinationAccountId]),
      createdBy: { role: "MERCHANT", id: ownerUserId },
      mode: "ITEM_QR",
      items: [{ itemId: "item-coffee", qty: 3 }],
      prices: {
        lookup: () => ({ name: "Yirgacheffe Coffee", price: 150 })
      }
    });

    assert.equal(pr.total, 450);

    // Persist to PostgreSQL
    await repo.save(pr);

    // Read back from PostgreSQL
    const fetched = await repo.findById(pr.paymentId);
    assert.ok(fetched);
    assert.equal(fetched.paymentId, pr.paymentId);
    assert.equal(fetched.total, 450);
    assert.equal(fetched.status, "DRAFT");
    assert.equal(fetched.lines.length, 1);
    assert.equal(fetched.lines[0].name, "Yirgacheffe Coffee");
    assert.equal(fetched.lines[0].qty, 3);
  } finally {
    await repo.close();
  }
});
