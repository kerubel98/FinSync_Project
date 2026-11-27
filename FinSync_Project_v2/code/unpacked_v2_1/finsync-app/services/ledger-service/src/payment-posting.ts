import { Journal } from "./journal";

/**
 * PaymentPosting (SRP): the entries each side records for a payment.
 *  Merchant: RECEIVABLE, SALES, BANK
 *  Cashier : PENDING_COLLECTION (asset), DUE_TO_MERCHANT (liability). They net to zero when the payment settles.
 */
export class PaymentPosting {
  static onAssigned(merchant: Journal, cashier: Journal | undefined, paymentId: string, amount: number): void {
    merchant.post(paymentId, [{ account: "RECEIVABLE", debit: amount }, { account: "SALES", credit: amount }]);
    cashier?.post(paymentId, [{ account: "PENDING_COLLECTION", debit: amount }, { account: "DUE_TO_MERCHANT", credit: amount }]);
  }
  /** Cart payments have no cashier pending entry until approved; they enter the merchant's books on approval. */
  static onApprovedCart(merchant: Journal, cashier: Journal | undefined, paymentId: string, amount: number): void {
    PaymentPosting.onAssigned(merchant, cashier, paymentId, amount);
  }
  static onSettled(merchant: Journal, cashier: Journal | undefined, paymentId: string, amount: number): void {
    merchant.post(paymentId, [{ account: "BANK", debit: amount }, { account: "RECEIVABLE", credit: amount }]);
    cashier?.post(paymentId, [{ account: "DUE_TO_MERCHANT", debit: amount }, { account: "PENDING_COLLECTION", credit: amount }]);
  }
  static onCancelled(merchant: Journal, cashier: Journal | undefined, paymentId: string, amount: number): void {
    merchant.post(paymentId, [{ account: "SALES", debit: amount }, { account: "RECEIVABLE", credit: amount }]);
    cashier?.post(paymentId, [{ account: "DUE_TO_MERCHANT", debit: amount }, { account: "PENDING_COLLECTION", credit: amount }]);
  }
}
