import { randomUUID } from "node:crypto";

export type TillSessionStatus = "OPEN" | "CLOSED" | "BALANCED" | "DISCREPANCY";
export type TillTransactionType = "CASH_SALE" | "QR_SALE" | "CASH_DROP" | "FLOAT_ADJUSTMENT";

export interface TillTransaction {
  txId: string;
  type: TillTransactionType;
  amount: number;
  reference: string;
  timestamp: string;
}

export interface TillCloseReport {
  sessionId: string;
  merchantId: string;
  cashierId: string;
  registerId: string;
  openingFloat: number;
  cashSales: number;
  qrSales: number;
  cashDrops: number;
  expectedCash: number;
  countedCash: number;
  cashVariance: number;
  status: "BALANCED" | "DISCREPANCY";
  openedAt: string;
  closedAt: string;
  closingNotes?: string;
}

export class TillSession {
  readonly sessionId: string;
  status: TillSessionStatus = "OPEN";
  readonly openedAt: string;
  closedAt?: string;
  transactions: TillTransaction[] = [];
  cashSales = 0;
  qrSales = 0;
  cashDrops = 0;
  countedCash?: number;
  cashVariance?: number;
  closingNotes?: string;

  constructor(
    readonly merchantId: string,
    readonly cashierId: string,
    readonly registerId: string,
    readonly openingFloat: number = 0,
    sessionId?: string,
    openedAt?: string
  ) {
    if (openingFloat < 0) {
      throw new Error("Opening float cannot be negative");
    }
    this.sessionId = sessionId ?? randomUUID();
    this.openedAt = openedAt ?? new Date().toISOString();
  }

  get expectedCash(): number {
    return Math.round((this.openingFloat + this.cashSales - this.cashDrops) * 100) / 100;
  }

  get totalSales(): number {
    return Math.round((this.cashSales + this.qrSales) * 100) / 100;
  }

  recordCashSale(amount: number, reference = "CASH-RECEIPT"): TillTransaction {
    if (this.status !== "OPEN") throw new Error(`Cannot record transaction in ${this.status} till session`);
    if (amount <= 0) throw new Error("Sale amount must be greater than zero");

    const tx: TillTransaction = {
      txId: randomUUID(),
      type: "CASH_SALE",
      amount,
      reference,
      timestamp: new Date().toISOString(),
    };
    this.transactions.push(tx);
    this.cashSales = Math.round((this.cashSales + amount) * 100) / 100;
    return tx;
  }

  recordQRSale(amount: number, paymentId: string): TillTransaction {
    if (this.status !== "OPEN") throw new Error(`Cannot record transaction in ${this.status} till session`);
    if (amount <= 0) throw new Error("Sale amount must be greater than zero");

    const tx: TillTransaction = {
      txId: randomUUID(),
      type: "QR_SALE",
      amount,
      reference: paymentId,
      timestamp: new Date().toISOString(),
    };
    this.transactions.push(tx);
    this.qrSales = Math.round((this.qrSales + amount) * 100) / 100;
    return tx;
  }

  recordCashDrop(amount: number, reason: string): TillTransaction {
    if (this.status !== "OPEN") throw new Error(`Cannot record cash drop in ${this.status} till session`);
    if (amount <= 0) throw new Error("Cash drop amount must be greater than zero");
    if (amount > this.expectedCash) throw new Error("Cash drop cannot exceed current expected cash");

    const tx: TillTransaction = {
      txId: randomUUID(),
      type: "CASH_DROP",
      amount,
      reference: reason,
      timestamp: new Date().toISOString(),
    };
    this.transactions.push(tx);
    this.cashDrops = Math.round((this.cashDrops + amount) * 100) / 100;
    return tx;
  }

  close(countedCash: number, notes?: string): TillCloseReport {
    if (this.status !== "OPEN") throw new Error(`Till session is already ${this.status}`);
    if (countedCash < 0) throw new Error("Counted cash cannot be negative");

    this.closedAt = new Date().toISOString();
    this.countedCash = countedCash;
    this.closingNotes = notes;
    const expected = this.expectedCash;
    this.cashVariance = Math.round((countedCash - expected) * 100) / 100;

    if (this.cashVariance === 0) {
      this.status = "BALANCED";
    } else {
      this.status = "DISCREPANCY";
    }

    return {
      sessionId: this.sessionId,
      merchantId: this.merchantId,
      cashierId: this.cashierId,
      registerId: this.registerId,
      openingFloat: this.openingFloat,
      cashSales: this.cashSales,
      qrSales: this.qrSales,
      cashDrops: this.cashDrops,
      expectedCash: expected,
      countedCash: this.countedCash,
      cashVariance: this.cashVariance,
      status: this.status,
      openedAt: this.openedAt,
      closedAt: this.closedAt,
      closingNotes: this.closingNotes,
    };
  }

  toJSON() {
    return {
      sessionId: this.sessionId,
      merchantId: this.merchantId,
      cashierId: this.cashierId,
      registerId: this.registerId,
      status: this.status,
      openingFloat: this.openingFloat,
      cashSales: this.cashSales,
      qrSales: this.qrSales,
      cashDrops: this.cashDrops,
      expectedCash: this.expectedCash,
      countedCash: this.countedCash,
      cashVariance: this.cashVariance,
      openedAt: this.openedAt,
      closedAt: this.closedAt,
      closingNotes: this.closingNotes,
      transactionCount: this.transactions.length,
    };
  }
}
