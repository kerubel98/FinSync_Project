import { randomUUID } from "crypto";

export interface PostingLine { account: string; debit?: number; credit?: number }
const cents = (n: number) => Math.round(n * 100);

/** JournalEntry (immutable): one balanced transaction made of lines. */
export class JournalEntry {
  readonly entryId = randomUUID();
  readonly postedAt = new Date();
  readonly lines: readonly PostingLine[];
  constructor(readonly ref: string, lines: PostingLine[]) {
    this.lines = Object.freeze(lines.map((l) => Object.freeze({ ...l })));
    Object.freeze(this);
  }
}

/** Journal (double-entry): one per merchant and one per cashier. Append-only; corrections are new entries. */
export class Journal {
  private _entries: JournalEntry[] = [];
  constructor(readonly ownerId: string, readonly ownerType: "MERCHANT" | "CASHIER" | "PAYER") {}

  get entries(): readonly JournalEntry[] { return this._entries; }

  post(ref: string, lines: PostingLine[]): JournalEntry {
    if (lines.length < 2) throw new Error("An entry needs at least two lines");
    let d = 0, c = 0;
    for (const l of lines) {
      if ((l.debit ?? 0) < 0 || (l.credit ?? 0) < 0) throw new Error("Amounts cannot be negative");
      if ((l.debit ?? 0) > 0 && (l.credit ?? 0) > 0) throw new Error("A line is either a debit or a credit");
      d += cents(l.debit ?? 0); c += cents(l.credit ?? 0);
    }
    if (d !== c || d === 0) throw new Error("Entry is not balanced");
    const e = new JournalEntry(ref, lines);
    this._entries.push(e);
    return e;
  }
  /** Net debit minus credit for an account, in currency units. */
  balance(account: string): number {
    let net = 0;
    for (const e of this._entries) for (const l of e.lines) if (l.account === account) net += cents(l.debit ?? 0) - cents(l.credit ?? 0);
    return net / 100;
  }
}
