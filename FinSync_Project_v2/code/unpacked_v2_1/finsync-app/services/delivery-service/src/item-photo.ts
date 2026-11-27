/** ItemPhoto (SRP): the photo and item ID the courier records at pickup. Kept as evidence for disputes. */
export class ItemPhoto {
  constructor(readonly photoRef: string, readonly itemId: string, readonly takenBy: string, readonly takenAt: Date = new Date()) {
    if (!photoRef) throw new Error("A photo is required");
    if (!/^[A-Za-z0-9-]{1,12}$/.test(itemId)) throw new Error("Item ID must be 1 to 12 letters, digits or dashes");
  }
}
