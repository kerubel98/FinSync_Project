export interface PriceChange { at: Date; by: string; from: number; to: number }

/** InventoryItem (SRP): name, live price, stock and pictures. The source of truth for every payment price. */
export class InventoryItem {
  readonly priceHistory: PriceChange[] = [];
  constructor(readonly itemId: string, readonly merchantId: string, public name: string, private price: number, public stock: number, public pictures: string[] = []) {
    if (price <= 0) throw new Error("Price must be positive");
  }
  get currentPrice(): number { return this.price; }
  setPrice(newPrice: number, by: string): void {
    if (newPrice <= 0) throw new Error("Price must be positive");
    this.priceHistory.push({ at: new Date(), by, from: this.price, to: newPrice });
    this.price = newPrice;
  }
}

export class Inventory {
  private items = new Map<string, InventoryItem>();
  add(i: InventoryItem): void { this.items.set(i.itemId, i); }
  /** Price lookup shape used by payment-service (IPriceSource). */
  lookup(merchantId: string, itemId: string): { name: string; price: number } | undefined {
    const i = this.items.get(itemId);
    return i && i.merchantId === merchantId ? { name: i.name, price: i.currentPrice } : undefined;
  }
}

/** DiscountOffer (SRP): a merchant-approved, time-limited price for ONE buyer. Nobody edits prices at the till. */
export class DiscountOffer {
  constructor(readonly itemId: string, readonly buyerId: string, readonly price: number, readonly expiresAt: Date, readonly approvedBy: string) {}
  isValidFor(buyerId: string, now: Date = new Date()): boolean { return buyerId === this.buyerId && now.getTime() <= this.expiresAt.getTime(); }
}
