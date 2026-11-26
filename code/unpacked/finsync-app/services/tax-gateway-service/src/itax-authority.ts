export interface TinResult { valid: boolean; legalName?: string }
export interface SaleReport { merchantTin: string; paymentId: string; amount: number; at: Date; itemCount: number }
export interface TaxNotice { merchantTin: string; period: string; amountDue: number; message: string }

/** ITaxAuthority (DIP): the agency that issues and verifies TINs is still to be confirmed. Everything depends on this interface. */
export interface ITaxAuthority {
  verifyTin(tin: string): Promise<TinResult>;
  reportSale(sale: SaleReport): Promise<void>;
  fetchNotices(tin: string): Promise<TaxNotice[]>;
}
export class TaxAuthorityGateway implements ITaxAuthority {
  private nope(): never { throw new Error("TaxAuthorityGateway not implemented: confirm the agency and obtain its interface spec"); }
  verifyTin(): Promise<TinResult> { return this.nope(); }
  reportSale(): Promise<void> { return this.nope(); }
  fetchNotices(): Promise<TaxNotice[]> { return this.nope(); }
}
export class InMemoryTaxAuthority implements ITaxAuthority {
  readonly reports: SaleReport[] = [];
  private notices: TaxNotice[] = [];
  constructor(private known: Map<string, string>) {}
  async verifyTin(tin: string): Promise<TinResult> { const n = this.known.get(tin); return n ? { valid: true, legalName: n } : { valid: false }; }
  async reportSale(s: SaleReport): Promise<void> { this.reports.push(s); }
  addNotice(n: TaxNotice): void { this.notices.push(n); }
  async fetchNotices(tin: string): Promise<TaxNotice[]> { return this.notices.filter((n) => n.merchantTin === tin); }
}
