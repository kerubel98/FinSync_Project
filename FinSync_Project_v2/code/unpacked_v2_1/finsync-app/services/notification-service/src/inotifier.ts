export type NotificationKind = "ORDER_ACCEPTED" | "DISPATCHED" | "ARRIVING" | "HANDOVER_STARTED" | "DELIVERED" | "DISPUTED";
export interface Notification { userId: string; kind: NotificationKind; orderId: string; message: string; at: Date }

/** INotifier (DIP): the app's in-app status stays the source of truth; push messages are a convenience that can be late or lost. */
export interface INotifier { notify(n: Notification): Promise<void> }

export class InMemoryNotifier implements INotifier {
  readonly sent: Notification[] = [];
  async notify(n: Notification): Promise<void> { this.sent.push(n); }
}

/** DeliveryNotifications (SRP): turns delivery events into messages for the right person. */
export class DeliveryNotifications {
  constructor(private readonly notifier: INotifier) {}
  onDispatched(e: { orderId: string; customerId: string; courierName: string; at: Date }): Promise<void> {
    return this.notifier.notify({ userId: e.customerId, kind: "DISPATCHED", orderId: e.orderId, message: `Your order is on its way with ${e.courierName}. You can follow it in the app.`, at: e.at });
  }
  onHandoverStarted(e: { orderId: string; customerId: string; at: Date }): Promise<void> {
    return this.notifier.notify({ userId: e.customerId, kind: "HANDOVER_STARTED", orderId: e.orderId, message: "Check the item photo and approve the delivery.", at: e.at });
  }
}
