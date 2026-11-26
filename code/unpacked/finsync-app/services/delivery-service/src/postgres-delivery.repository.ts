import { Pool } from "pg";
import { DeliveryOrder, DeliveryStatus, Fees, GeoPoint } from "./delivery-order";
import { FundLock } from "./fund-lock";

export interface PostgresConfig {
  host?: string;
  port?: number;
  database?: string;
  user?: string;
  password?: string;
}

export class PostgresDeliveryRepository {
  private pool: Pool;

  constructor(config?: PostgresConfig) {
    this.pool = new Pool({
      host: config?.host ?? process.env.PGHOST ?? "localhost",
      port: config?.port ?? Number(process.env.PGPORT ?? 5433),
      database: config?.database ?? process.env.PGDATABASE ?? "finsync",
      user: config?.user ?? process.env.PGUSER ?? "finsync",
      password: config?.password ?? process.env.PGPASSWORD ?? "finsync_dev_only",
      max: 10,
    });
  }

  async save(order: DeliveryOrder): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");

      await client.query(
        `INSERT INTO delivery_orders (
          order_id, payer_id, merchant_id, provider_id, status,
          item_total, delivery_fee, service_fee, dest_lat, dest_lng,
          scan_radius_meters, qr_token, lock_id, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW())
        ON CONFLICT (order_id) DO UPDATE SET
          provider_id = EXCLUDED.provider_id,
          status = EXCLUDED.status,
          qr_token = EXCLUDED.qr_token,
          lock_id = EXCLUDED.lock_id,
          updated_at = NOW()`,
        [
          order.orderId,
          order.payerId,
          order.merchantId,
          order.providerId ?? null,
          order.status,
          order.fees.itemTotal,
          order.fees.deliveryFee,
          order.fees.serviceFee,
          order.destination.lat,
          order.destination.lng,
          order.scanRadiusMeters,
          order.qrToken ?? null,
          order.lock?.lockId ?? null,
        ]
      );

      // Record outbox event for Kafka streaming
      await client.query(
        `INSERT INTO outbox_events (aggregate_type, aggregate_id, event_type, payload)
         VALUES ($1, $2, $3, $4)`,
        [
          "DELIVERY",
          order.orderId,
          `DELIVERY_${order.status}`,
          JSON.stringify({
            orderId: order.orderId,
            payerId: order.payerId,
            merchantId: order.merchantId,
            providerId: order.providerId,
            status: order.status,
            lockAmount: order.lockAmount,
            timestamp: new Date().toISOString(),
          }),
        ]
      );

      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  }

  async findById(orderId: string): Promise<DeliveryOrder | undefined> {
    const res = await this.pool.query(
      `SELECT order_id, payer_id, merchant_id, provider_id, status,
              item_total, delivery_fee, service_fee, dest_lat, dest_lng,
              scan_radius_meters, qr_token, lock_id
       FROM delivery_orders WHERE order_id = $1`,
      [orderId]
    );
    if (res.rows.length === 0) return undefined;
    const r = res.rows[0];

    const fees: Fees = {
      itemTotal: Number(r.item_total),
      deliveryFee: Number(r.delivery_fee),
      serviceFee: Number(r.service_fee),
    };
    const dest: GeoPoint = {
      lat: Number(r.dest_lat),
      lng: Number(r.dest_lng),
    };

    const lock = r.lock_id
      ? new FundLock(r.lock_id, r.payer_id, "ref", (Number(r.item_total) + Number(r.delivery_fee) + Number(r.service_fee)), new Date())
      : undefined;

    return DeliveryOrder.rehydrate({
      orderId: r.order_id,
      payerId: r.payer_id,
      merchantId: r.merchant_id,
      fees,
      destination: dest,
      scanRadiusMeters: r.scan_radius_meters,
      status: r.status as DeliveryStatus,
      providerId: r.provider_id ?? undefined,
      qrToken: r.qr_token ?? undefined,
      lock,
    });
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
