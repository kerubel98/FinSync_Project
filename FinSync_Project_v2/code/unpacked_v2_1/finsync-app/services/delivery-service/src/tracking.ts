import { GeoPoint } from "./delivery-order";

/**
 * TrackingSession (SRP): live position and arrival time of one delivery.
 * Only the merchant and the customer of that order can look, and only while the delivery is active.
 */
export class TrackingSession {
  private _active = true;
  private last?: { point: GeoPoint; etaMinutes: number; at: Date };
  constructor(readonly orderId: string, private readonly merchantId: string, private readonly customerId: string, private readonly courierId: string) {}
  get active(): boolean { return this._active; }
  update(courierId: string, point: GeoPoint, etaMinutes: number, now: Date = new Date()): void {
    if (courierId !== this.courierId) throw new Error("Only the assigned courier can report a position");
    if (!this._active) throw new Error("Tracking has ended");
    this.last = { point, etaMinutes, at: now };
  }
  canView(userId: string): boolean { return this._active && (userId === this.merchantId || userId === this.customerId); }
  latest(userId: string) {
    if (!this.canView(userId)) throw new Error("Not allowed to follow this delivery");
    return this.last;
  }
  stop(): void { this._active = false; this.last = undefined; }
}
