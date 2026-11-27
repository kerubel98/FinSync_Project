import { randomUUID } from "crypto";

export enum PaymentStatus {
  DRAFT = "DRAFT", PENDING_APPROVAL = "PENDING_APPROVAL", ASSIGNED = "ASSIGNED", ISSUED = "ISSUED", PAID = "PAID",
  SETTLED = "SETTLED", EXPIRED = "EXPIRED", CANCEL_REQUESTED = "CANCEL_REQUESTED", CANCELLED = "CANCELLED",
}
export type PaymentMode = "ITEM_QR" | "ASSIGNED" | "CART";
export type Role = "MERCHANT" | "CASHIER" | "SYSTEM";
export interface LineItem { itemId: string; name: string; unitPrice: number; qty: number }
export interface IPriceSource { lookup(merchantId: string, itemId: string): { name: string; price: number } | undefined }

export interface CreateParams {
  merchantId: string; destinationAccountId: string; registeredAccountIds: Set<string>;
  createdBy: { role: Role; id: string }; mode: PaymentMode;
  items: { itemId: string; qty: number }[]; prices: IPriceSource;
}

/**
 * PaymentRequest (OCP, state machine). Fixed rules enforced HERE and not configurable by governance:
 *  1. money goes only to an account the merchant registered; a cashier is never a beneficiary
 *  2. amounts come only from the price source (inventory); callers supply item ids and quantities, never prices
 *  3. state changes only through the methods below
 */
export class PaymentRequest {
  readonly paymentId: string;
  private _status = PaymentStatus.DRAFT;
  private _assignedTo?: string;
  private _qr?: { token: string; expiresAt: Date };
  private _paidBy?: { payerId: string; bankAccountId: string };
  private _cancelRequestedBy?: string;

  private constructor(
    readonly merchantId: string,
    readonly destinationAccountId: string,
    readonly createdBy: { role: Role; id: string },
    readonly mode: PaymentMode,
    readonly lines: LineItem[],
    paymentId?: string
  ) {
    this.paymentId = paymentId ?? randomUUID();
  }

  static rehydrate(p: {
    paymentId: string;
    merchantId: string;
    destinationAccountId: string;
    createdBy: { role: Role; id: string };
    mode: PaymentMode;
    lines: LineItem[];
    status: PaymentStatus;
    assignedTo?: string;
    qr?: { token: string; expiresAt: Date };
    paidBy?: { payerId: string; bankAccountId: string };
    cancelRequestedBy?: string;
  }): PaymentRequest {
    const pr = new PaymentRequest(p.merchantId, p.destinationAccountId, p.createdBy, p.mode, p.lines, p.paymentId);
    pr._status = p.status;
    pr._assignedTo = p.assignedTo;
    pr._qr = p.qr;
    pr._paidBy = p.paidBy;
    pr._cancelRequestedBy = p.cancelRequestedBy;
    return pr;
  }

  static create(p: CreateParams): PaymentRequest {
    if (!p.registeredAccountIds.has(p.destinationAccountId)) throw new Error("Destination is not a registered merchant account");
    if (p.items.length === 0) throw new Error("A payment needs at least one item");
    const lines = p.items.map((i) => {
      if (!Number.isInteger(i.qty) || i.qty <= 0) throw new Error("Quantity must be a positive whole number");
      const found = p.prices.lookup(p.merchantId, i.itemId);
      if (!found) throw new Error(`Item ${i.itemId} is not in this merchant's inventory`);
      return { itemId: i.itemId, name: found.name, unitPrice: found.price, qty: i.qty };
    });
    return new PaymentRequest(p.merchantId, p.destinationAccountId, p.createdBy, p.mode, lines);
  }

  get status(): PaymentStatus { return this._status; }
  get total(): number { return Math.round(this.lines.reduce((s, l) => s + l.unitPrice * l.qty, 0) * 100) / 100; }
  get assignedTo(): string | undefined { return this._assignedTo; }
  get qr(): { token: string; expiresAt: Date } | undefined { return this._qr; }
  get paidBy() { return this._paidBy; }
  get cancelRequestedBy(): string | undefined { return this._cancelRequestedBy; }

  private move(from: PaymentStatus[], to: PaymentStatus): void {
    if (!from.includes(this._status)) throw new Error(`Illegal transition ${this._status} -> ${to}`);
    this._status = to;
  }

  submitForApproval(): void { this.move([PaymentStatus.DRAFT], PaymentStatus.PENDING_APPROVAL); }
  approve(by: Role, qr: { token: string; expiresAt: Date }): void {
    if (by !== "MERCHANT") throw new Error("Only the merchant can approve");
    this.move([PaymentStatus.PENDING_APPROVAL], PaymentStatus.ISSUED); this._qr = qr;
  }
  /** For item scans and for policies that do not require approval. */
  issueWithoutApproval(qr: { token: string; expiresAt: Date }, policyRequiresApproval: boolean): void {
    if (policyRequiresApproval) throw new Error("Governance requires merchant approval for this payment");
    this.move([PaymentStatus.DRAFT], PaymentStatus.ISSUED); this._qr = qr;
  }
  assignTo(cashierId: string, by: Role): void {
    if (by !== "MERCHANT" || this.createdBy.role !== "MERCHANT") throw new Error("Only the merchant can assign a pending payment");
    this.move([PaymentStatus.DRAFT], PaymentStatus.ASSIGNED); this._assignedTo = cashierId;
  }
  issueFromAssigned(cashierId: string, qr: { token: string; expiresAt: Date }): void {
    if (cashierId !== this._assignedTo) throw new Error("Only the assigned cashier can collect this payment");
    this.move([PaymentStatus.ASSIGNED], PaymentStatus.ISSUED); this._qr = qr;
  }
  markPaid(payerId: string, bankAccountId: string, now: Date = new Date()): void {
    if (this._qr && now.getTime() > this._qr.expiresAt.getTime()) { this.expire(now); throw new Error("Payment code expired"); }
    this.move([PaymentStatus.ISSUED], PaymentStatus.PAID); this._paidBy = { payerId, bankAccountId };
  }
  markSettled(): void { this.move([PaymentStatus.PAID], PaymentStatus.SETTLED); }
  expire(now: Date = new Date()): void {
    if (this._status === PaymentStatus.ISSUED && this._qr && now.getTime() > this._qr.expiresAt.getTime()) this._status = PaymentStatus.EXPIRED;
  }
  requestCancel(byId: string): void { this.move([PaymentStatus.ASSIGNED, PaymentStatus.ISSUED], PaymentStatus.CANCEL_REQUESTED); this._cancelRequestedBy = byId; }
  approveCancel(by: Role): void {
    if (by !== "MERCHANT") throw new Error("Only the merchant can approve a cancellation");
    this.move([PaymentStatus.CANCEL_REQUESTED], PaymentStatus.CANCELLED);
  }
}
