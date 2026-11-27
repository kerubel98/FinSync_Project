import { randomUUID } from "crypto";
import { CodeService } from "./codes";
import { ItemPhoto } from "./item-photo";

export enum DeliveryStatus {
  REQUESTED = "REQUESTED", RESERVED = "RESERVED", ACCEPTED = "ACCEPTED", ASSIGNED = "ASSIGNED", PICKUP_PREPARED = "PICKUP_PREPARED",
  DISPATCHED = "DISPATCHED", IN_TRANSIT = "IN_TRANSIT", HANDOVER_STARTED = "HANDOVER_STARTED", APPROVED = "APPROVED", SETTLED = "SETTLED",
  DECLINED = "DECLINED", CANCEL_REQUESTED = "CANCEL_REQUESTED", CANCELLED = "CANCELLED", DISPUTED = "DISPUTED",
}
const S = DeliveryStatus;
export interface GeoPoint { lat: number; lng: number }
export interface Place { area: string; address: string; phone?: string }
export interface Fees { itemTotal: number; deliveryFee: number; serviceFee: number }
export interface Item { name: string; weightKg?: number; pictureRef?: string }
export interface Split { recipientAccountId: string; amount: number; purpose: string }
export interface DispatchEvent { orderId: string; courierId: string; itemId: string; at: Date }
export type ScanResult = { ok: true } | { ok: false; reason: string };
export type DispatchResult = { ok: true; event: DispatchEvent } | { ok: false; reason: string };

const cents = (n: number) => Math.round(n * 100);
export function distanceMeters(a: GeoPoint, b: GeoPoint): number {
  const R = 6371000, rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * DeliveryOrder (OCP, state machine).
 *  - the amount is a reserve inside the customer's FinSync balance (see balance-service), not a new bank lock
 *  - dispatch happens only when the merchant scans the courier's pickup code
 *  - a handover scan only STARTS approval; payment needs the customer to approve after seeing the item photo
 *  - before the merchant accepts the customer cancels freely; afterwards only the merchant can approve a cancellation
 */
export class DeliveryOrder {
  readonly orderId = randomUUID();
  private _status = S.REQUESTED;
  private _reserveId?: string;
  private _courierId?: string;
  private _photo?: ItemPhoto;
  private _dispatched = false;

  constructor(readonly payerId: string, readonly merchantId: string, readonly fees: Fees, readonly item: Item,
    readonly pickup: Place, readonly dropoff: Place, readonly dropoffGps: GeoPoint,
    readonly scanRadiusMeters = 100, readonly pickupTtlSeconds = 4 * 3600, readonly handoverTtlSeconds = 15 * 60) {
    if (Object.values(fees).some((v) => v < 0) || fees.itemTotal <= 0) throw new Error("Invalid fees");
  }
  get status(): DeliveryStatus { return this._status; }
  get courierId(): string | undefined { return this._courierId; }
  get reserveId(): string | undefined { return this._reserveId; }
  get photo(): ItemPhoto | undefined { return this._photo; }
  get reserveAmount(): number { return (cents(this.fees.itemTotal) + cents(this.fees.deliveryFee) + cents(this.fees.serviceFee)) / 100; }
  /** Couriers see an order in the portal only after the merchant accepts and until one is assigned. */
  get visibleToProviders(): boolean { return this._status === S.ACCEPTED; }

  private move(from: DeliveryStatus[], to: DeliveryStatus): void {
    if (!from.includes(this._status)) throw new Error(`Illegal transition ${this._status} -> ${to}`);
    this._status = to;
  }

  reserve(r: { reserveId: string; payerId: string; amount: number }): void {
    if (r.payerId !== this.payerId) throw new Error("Reserve belongs to a different customer");
    if (cents(r.amount) !== cents(this.reserveAmount)) throw new Error("Reserve must equal item price plus delivery and service fees");
    this.move([S.REQUESTED], S.RESERVED); this._reserveId = r.reserveId;
  }
  accept(by: "MERCHANT" | "CUSTOMER" | "COURIER"): void {
    if (by !== "MERCHANT") throw new Error("Only the merchant can accept");
    this.move([S.RESERVED], S.ACCEPTED);
  }
  /** Returns the reserve to release. */
  decline(by: "MERCHANT" | "CUSTOMER" | "COURIER"): string | undefined {
    if (by !== "MERCHANT") throw new Error("Only the merchant can decline");
    this.move([S.RESERVED], S.DECLINED); return this._reserveId;
  }
  assign(courierId: string): void { this.move([S.ACCEPTED], S.ASSIGNED); this._courierId = courierId; }

  /** What a courier sees in the portal: areas only, no addresses or phone numbers. */
  portalView(): { orderId: string; pickupArea: string; dropoffArea: string; courierFee: number; itemSummary: string } | undefined {
    if (!this.visibleToProviders) return undefined;
    return { orderId: this.orderId, pickupArea: this.pickup.area, dropoffArea: this.dropoff.area, courierFee: this.fees.deliveryFee,
      itemSummary: this.item.weightKg ? `${this.item.name}, ${this.item.weightKg} kg` : this.item.name };
  }
  /** What the assigned courier sees: the full drop-off address only after the merchant has dispatched. */
  courierView(courierId: string) {
    if (courierId !== this._courierId) throw new Error("Not your order");
    return { orderId: this.orderId, item: this.item, itemId: this._photo?.itemId, pickup: this.pickup,
      dropoff: this._dispatched ? this.dropoff : { area: this.dropoff.area, address: "Shown after dispatch" } };
  }

  /** Returns the pickup code. */
  preparePickup(courierId: string, photo: ItemPhoto, codes: CodeService, now: Date = new Date()): string {
    if (courierId !== this._courierId) throw new Error("Only the assigned courier can prepare pickup");
    this.move([S.ASSIGNED], S.PICKUP_PREPARED); this._photo = photo;
    return codes.issue("PICKUP", this.orderId, "COURIER", this.pickupTtlSeconds, now);
  }
  dispatch(token: string, scannedByMerchantId: string, codes: CodeService, now: Date = new Date()): DispatchResult {
    if (this._status !== S.PICKUP_PREPARED) return { ok: false, reason: "Pickup is not ready" };
    if (scannedByMerchantId !== this.merchantId) return { ok: false, reason: "Only the order's merchant can dispatch it" };
    const v = codes.verify(token, now);
    if (!v.ok) return { ok: false, reason: v.reason };
    if (v.payload.k !== "PICKUP" || v.payload.oid !== this.orderId) return { ok: false, reason: "Code is not for this order" };
    if (!codes.use(v.payload)) return { ok: false, reason: "Code already used" };
    this._status = S.DISPATCHED; this._dispatched = true;
    return { ok: true, event: { orderId: this.orderId, courierId: this._courierId!, itemId: this._photo!.itemId, at: now } };
  }
  startTransit(courierId: string): void {
    if (courierId !== this._courierId) throw new Error("Only the assigned courier can start the trip");
    this.move([S.DISPATCHED], S.IN_TRANSIT);
  }

  /** Either side can make the handover code. The OTHER side scans it. */
  issueHandoverCode(by: { role: "COURIER" | "CUSTOMER"; id: string }, codes: CodeService, now: Date = new Date()): string {
    if (this._status !== S.IN_TRANSIT) throw new Error("Handover is only possible while the order is in transit");
    if (by.role === "COURIER" && by.id !== this._courierId) throw new Error("Not the assigned courier");
    if (by.role === "CUSTOMER" && by.id !== this.payerId) throw new Error("Not the customer");
    return codes.issue("HANDOVER", this.orderId, by.role, this.handoverTtlSeconds, now);
  }
  /** The code is used up only after every other check passes. */
  startHandover(token: string, scanner: { role: "COURIER" | "CUSTOMER"; id: string }, gps: GeoPoint, codes: CodeService, now: Date = new Date()): ScanResult {
    if (this._status !== S.IN_TRANSIT) return { ok: false, reason: "Order is not out for delivery" };
    const v = codes.verify(token, now);
    if (!v.ok) return { ok: false, reason: v.reason };
    const p = v.payload;
    if (p.k !== "HANDOVER" || p.oid !== this.orderId) return { ok: false, reason: "Code is not for this order" };
    const rightScanner = p.by === "COURIER" ? scanner.role === "CUSTOMER" && scanner.id === this.payerId : scanner.role === "COURIER" && scanner.id === this._courierId;
    if (!rightScanner) return { ok: false, reason: "The other person must scan this code" };
    if (distanceMeters(gps, this.dropoffGps) > this.scanRadiusMeters) return { ok: false, reason: "Not at the delivery location" };
    if (!codes.use(p)) return { ok: false, reason: "Code already used" };
    this._status = S.HANDOVER_STARTED;
    return { ok: true };
  }
  approve(byCustomerId: string): void {
    if (byCustomerId !== this.payerId) throw new Error("Only the customer can approve");
    this.move([S.HANDOVER_STARTED], S.APPROVED);
  }
  dispute(byCustomerId: string): void {
    if (byCustomerId !== this.payerId) throw new Error("Only the customer can report a problem");
    this.move([S.HANDOVER_STARTED], S.DISPUTED);
  }
  /** Returns the reserve to pay out and how to split it. */
  settle(merchantAccountId: string, courierAccountId: string, platformAccountId: string): { reserveId: string; splits: Split[] } {
    this.move([S.APPROVED], S.SETTLED);
    return { reserveId: this._reserveId!, splits: [
      { recipientAccountId: merchantAccountId, amount: this.fees.itemTotal, purpose: "item" },
      { recipientAccountId: courierAccountId, amount: this.fees.deliveryFee, purpose: "delivery" },
      { recipientAccountId: platformAccountId, amount: this.fees.serviceFee, purpose: "service fee" } ] };
  }

  /** Free for the customer before the merchant accepts. Returns the reserve to release. */
  cancelByCustomer(): string | undefined { this.move([S.REQUESTED, S.RESERVED], S.CANCELLED); return this._reserveId; }
  requestCancel(byCustomerId: string): void {
    if (byCustomerId !== this.payerId) throw new Error("Only the customer can request cancellation");
    this.move([S.ACCEPTED, S.ASSIGNED, S.PICKUP_PREPARED, S.DISPATCHED, S.IN_TRANSIT], S.CANCEL_REQUESTED);
  }
  approveCancel(by: "MERCHANT" | "CUSTOMER"): string | undefined {
    if (by !== "MERCHANT") throw new Error("Only the merchant can approve a cancellation");
    this.move([S.CANCEL_REQUESTED], S.CANCELLED); return this._reserveId;
  }
}
