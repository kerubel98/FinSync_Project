import { Journal } from "./journal";

export interface DayItem { paymentId: string; amount: number; status: "SETTLED" | "CANCELLED" | "PENDING" }
export interface CloseReport {
  settledTotal: number; cancelledTotal: number; openItems: DayItem[];
  expectedPending: number; ledgerPending: number; balanced: boolean; canClose: boolean;
}

/** EndOfDayClose (SRP): compares a cashier's day against their books. */
export class EndOfDayClose {
  static run(cashier: Journal, items: DayItem[], opts: { carryOverOpen: boolean } = { carryOverOpen: false }): CloseReport {
    const sum = (s: DayItem["status"]) => Math.round(items.filter((i) => i.status === s).reduce((t, i) => t + i.amount, 0) * 100) / 100;
    const openItems = items.filter((i) => i.status === "PENDING");
    const expectedPending = sum("PENDING");
    const ledgerPending = cashier.balance("PENDING_COLLECTION");
    const balanced = Math.round(expectedPending * 100) === Math.round(ledgerPending * 100);
    return { settledTotal: sum("SETTLED"), cancelledTotal: sum("CANCELLED"), openItems, expectedPending, ledgerPending, balanced,
      canClose: balanced && (openItems.length === 0 || opts.carryOverOpen) };
  }
}
