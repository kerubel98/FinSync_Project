import { Journal } from "./journal";

export interface SettlementLine { paymentId: string; amount: number }
export interface Discrepancy { paymentId: string; reason: string; delta: number }

/** ReconciliationService (SRP): compares an EthSwitch settlement file with the merchant's BANK debits. Read-only. */
export class ReconciliationService {
  compare(settlement: SettlementLine[], merchant: Journal): Discrepancy[] {
    const book = new Map<string, number>();
    for (const e of merchant.entries) for (const l of e.lines) if (l.account === "BANK" && l.debit) book.set(e.ref, (book.get(e.ref) ?? 0) + Math.round(l.debit * 100));
    const file = new Map<string, number>();
    for (const s of settlement) file.set(s.paymentId, (file.get(s.paymentId) ?? 0) + Math.round(s.amount * 100));
    const out: Discrepancy[] = [];
    for (const [id, amt] of file) {
      if (!book.has(id)) out.push({ paymentId: id, reason: "In settlement file but not in books", delta: amt / 100 });
      else if (book.get(id) !== amt) out.push({ paymentId: id, reason: "Amount mismatch", delta: (amt - book.get(id)!) / 100 });
    }
    for (const [id, amt] of book) if (!file.has(id)) out.push({ paymentId: id, reason: "In books but not in settlement file", delta: -amt / 100 });
    return out;
  }
}
