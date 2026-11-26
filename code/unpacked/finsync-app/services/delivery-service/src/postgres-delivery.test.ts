import test from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { PostgresDeliveryRepository } from "./postgres-delivery.repository";
import { DeliveryOrder } from "./delivery-order";
import { DeliveryQR, InMemoryNonceStore } from "./delivery-qr";
import { FundLock } from "./fund-lock";

test("PostgresDeliveryRepository - Persists and retrieves DeliveryOrder in PostgreSQL", async () => {
  const pool = new Pool({
    host: "localhost",
    port: 5433,
    database: "finsync",
    user: "finsync",
    password: "finsync_dev_only",
  });

  const repo = new PostgresDeliveryRepository();
  const deliveryQr = new DeliveryQR("test-secret", new InMemoryNonceStore());

  const payerId = randomUUID();
  const merchantId = randomUUID();

  // Seed user and merchant FK requirements
  await pool.query(
    `INSERT INTO users (user_id, national_id_hash, phone, kyc_status, roles)
     VALUES ($1, $2, $3, 'VERIFIED', ARRAY['PAYER']),
            ($4, $5, $6, 'VERIFIED', ARRAY['MERCHANT'])`,
    [
      payerId,
      `hash-del-payer-${randomUUID()}`,
      `+2519${Math.floor(10000000 + Math.random() * 90000000)}`,
      merchantId,
      `hash-del-merch-${randomUUID()}`,
      `+2519${Math.floor(10000000 + Math.random() * 90000000)}`,
    ]
  );
  await pool.query(
    `INSERT INTO merchants (merchant_id, owner_user_id, tin, kind, auth_status)
     VALUES ($1, $2, $3, 'PHYSICAL', 'AUTHORIZED')`,
    [merchantId, merchantId, `TIN-DEL-${randomUUID().slice(0, 8)}`]
  );

  const order = new DeliveryOrder(
    payerId,
    merchantId,
    { itemTotal: 1200, deliveryFee: 150, serviceFee: 50 },
    { lat: 9.0123, lng: 38.7654 },
    100
  );
  const lock = new FundLock(`lock-${Date.now()}`, payerId, "ref", order.lockAmount, new Date());
  order.confirmLock(lock);
  order.merchantConfirm(deliveryQr);

  // 1. Save order to Postgres
  await repo.save(order);

  // 2. Retrieve order from Postgres
  const fetched = await repo.findById(order.orderId);
  assert.ok(fetched);
  assert.equal(fetched.orderId, order.orderId);
  assert.equal(fetched.payerId, payerId);
  assert.equal(fetched.merchantId, merchantId);
  assert.equal(fetched.status, "MERCHANT_CONFIRMED");
  assert.equal(fetched.lockAmount, 1400); // 1200 + 150 + 50
  assert.ok(fetched.qrToken);

  // 3. Update pickup & scan
  fetched.pickUp("courier-123");
  await repo.save(fetched);

  const updated = await repo.findById(order.orderId);
  assert.equal(updated?.status, "PICKED_UP");
  assert.equal(updated?.providerId, "courier-123");

  // Verify outbox rows created
  const outboxRes = await pool.query(
    `SELECT outbox_id, aggregate_type, aggregate_id FROM outbox_events WHERE aggregate_id = $1`,
    [order.orderId]
  );
  assert.ok(outboxRes.rows.length >= 2);

  await repo.close();
  await pool.end();
});
