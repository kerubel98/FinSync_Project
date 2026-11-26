import { randomUUID } from "crypto";
import { DeliveryQR } from "./delivery-qr";
import { FundLock } from "./fund-lock";

export enum DeliveryStatus {
  REQUESTED = "REQUESTED", FUNDS_LOCKED = "FUNDS_LOCKED", MERCHANT_CONFIRMED = "MERCHANT_CONFIRMED", PICKED_UP = "PICKED_UP",
  DELIVERED = "DELIVERED", SETTLED = "SETTLED", CANCEL_REQUESTED = "CANCEL_REQUESTED", CANCELLED = "CANCELLED",
}
export interface GeoPoint { lat: number; lng: number }
export interface Fees { itemTotal: number; deliveryFee: number; serviceFee: number }
export interface Split { recipientAccountId: string; amount: number; purpose: string }
export type ScanResult = { ok: true } | { ok: false; reason: string };

const cents = (n: number) => Math.round(n * 100);
export function distanceMeters(a: GeoPoint, b: GeoPoint): number {
  const R = 6371000, rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * DeliveryOrder (OCP, state machine). Cancellation rules:
 *  - before the merchant confirms, the payer cancels freely
 *  - after, a cancellation needs the merchant's approval
 */
export class DeliveryOrder {
  readonly orderId: string;
  readonly scanRadiusMeters: number;
  private _status = DeliveryStatus.REQUESTED;
  private _lock?: FundLock;
  private _qrToken?: string;
  private _providerId?: string;

  constructor(
    readonly payerId: string,
    readonly merchantId: string,
    readonly fees: Fees,
    readonly destination: GeoPoint,
    scanRadiusMeters?: number,
    orderId?: string
  ) {
    this.orderId = orderId ?? randomUUID();
    this.scanRadiusMeters = scanRadiusMeters ?? 100;
    if (Object.values(fees).some((v) => v < 0) || fees.itemTotal <= 0) throw new Error("Invalid fees");
  }
  get status(): DeliveryStatus { return this._status; }
  get lock(): FundLock | undefined { return this._lock; }
  get lockAmount(): number { return (cents(this.fees.itemTotal) + cents(this.fees.deliveryFee) + cents(this.fees.serviceFee)) / 100; }
  get qrToken(): string | undefined { return this._qrToken; }
  get providerId(): string | undefined { return this._providerId; }

  /**
   * Rehydrates a persisted DeliveryOrder from the database repository.
   * Eliminates public mutable setters to protect FSM integrity (AUD-PLAT-010).
   */
  static rehydrate(params: {
    orderId: string;
    payerId: string;
    merchantId: string;
    fees: Fees;
    destination: GeoPoint;
    scanRadiusMeters: number;
    status: DeliveryStatus;
    providerId?: string;
    qrToken?: string;
    lock?: FundLock;
  }): DeliveryOrder {
    const order = new DeliveryOrder(
      params.payerId,
      params.merchantId,
      params.fees,
      params.destination,
      params.scanRadiusMeters,
      params.orderId
    );
    order._status = params.status;
    order._providerId = params.providerId;
    order._qrToken = params.qrToken;
    order._lock = params.lock;
    return order;
  }

  /** Providers see an order only after the merchant confirms and until one picks it. */
  get visibleToProviders(): boolean { return this._status === DeliveryStatus.MERCHANT_CONFIRMED; }

  private move(from: DeliveryStatus[], to: DeliveryStatus) {
    if (!from.includes(this._status)) throw new Error(`Illegal transition ${this._status} -> ${to}`);
    this._status = to;
  }
  confirmLock(lock: FundLock): void {
    if (lock.status !== "LOCKED") throw new Error("Funds are not locked");
    if (lock.payerId !== this.payerId) throw new Error("Lock belongs to a different payer");
    if (cents(lock.amount) !== cents(this.lockAmount)) throw new Error("Locked amount must equal item price plus delivery and service fees");
    this.move([DeliveryStatus.REQUESTED], DeliveryStatus.FUNDS_LOCKED); this._lock = lock;
  }
  merchantConfirm(qr: DeliveryQR, now: Date = new Date()): void {
    this.move([DeliveryStatus.FUNDS_LOCKED], DeliveryStatus.MERCHANT_CONFIRMED);
    this._qrToken = qr.issue(this.orderId, undefined, now);
  }
  pickUp(providerId: string): void { this.move([DeliveryStatus.MERCHANT_CONFIRMED], DeliveryStatus.PICKED_UP); this._providerId = providerId; }

  /** Order of checks matters: the code is only burned after every other check passes. */
  scanDelivery(token: string, payerId: string, gps: GeoPoint, qr: DeliveryQR, now: Date = new Date()): ScanResult {
    if (this._status !== DeliveryStatus.PICKED_UP) return { ok: false, reason: "Order is not out for delivery" };
    if (payerId !== this.payerId) return { ok: false, reason: "Only the payer can confirm delivery" };
    const v = qr.verify(token, now);
    if (!v.ok) return { ok: false, reason: v.reason };
    if (v.payload.oid !== this.orderId) return { ok: false, reason: "Code is for a different order" };
    if (distanceMeters(gps, this.destination) > this.scanRadiusMeters) return { ok: false, reason: "Not at the delivery location" };
    if (!qr.use(v.payload)) return { ok: false, reason: "Code already used" };
    this._status = DeliveryStatus.DELIVERED;
    return { ok: true };
  }
  /** Returns the multi-recipient split to hand to IPaymentRail.settleLock, and marks the order settled. */
  settle(merchantAccountId: string, providerAccountId: string, platformAccountId: string): Split[] {
    this.move([DeliveryStatus.DELIVERED], DeliveryStatus.SETTLED);
    if (this._lock) this._lock.status = "SETTLED";
    return [
      { recipientAccountId: merchantAccountId, amount: this.fees.itemTotal, purpose: "item" },
      { recipientAccountId: providerAccountId, amount: this.fees.deliveryFee, purpose: "delivery" },
      { recipientAccountId: platformAccountId, amount: this.fees.serviceFee, purpose: "service fee" },
    ];
  }
  cancelByPayer(): FundLock | undefined {
    this.move([DeliveryStatus.REQUESTED, DeliveryStatus.FUNDS_LOCKED], DeliveryStatus.CANCELLED);
    return this._lock;
  }
  requestCancel(byPayerId: string): void {
    if (byPayerId !== this.payerId) throw new Error("Only the payer can request cancellation");
    this.move([DeliveryStatus.MERCHANT_CONFIRMED, DeliveryStatus.PICKED_UP], DeliveryStatus.CANCEL_REQUESTED);
  }
  approveCancel(by: "MERCHANT" | "PAYER"): FundLock | undefined {
    if (by !== "MERCHANT") throw new Error("Only the merchant can approve a cancellation");
    this.move([DeliveryStatus.CANCEL_REQUESTED], DeliveryStatus.CANCELLED);
    return this._lock;
  }
}
