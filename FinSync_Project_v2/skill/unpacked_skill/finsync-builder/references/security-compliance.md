# Security rules and risks

## Fixed rules (enforced in code)
1. Payments go only to a registered `MerchantAccount`; cashiers are never beneficiaries; prices come from inventory.
2. Payment tokens are signed, timestamped, expiring, single-use.
3. The balance cannot go negative; reserves cannot exceed available balance; a half-failed payout stops the account.
4. Dispatch needs the merchant's scan; a handover scan alone never pays; the customer approves after seeing the item photo.
5. A handover code is scanned by the OTHER side, at the drop-off place, before it is consumed.
6. Couriers see areas until assigned and the drop-off address only after dispatch; tracking is two-party and ends at delivery.
7. Cancellation after the merchant accepts needs the merchant. Cashier eligibility blocks unrelated business owners.
8. Journals are append-only and balanced.

## Residual risks
Fake QR shown outside the app; sticker over an item QR; several accounts per person (needs unique KYC); limits checked only on the phone;
balance drifting from the bank lock; reserves stuck when a merchant never answers (needs timeouts); fake pickup photos; location and
photo privacy; lost notifications (the in-app status is the source of truth); sales data sent to the tax authority.

## Always
Hash the National ID with a keyed hash in production. Never store full account numbers. Log governance changes. Keep photos and location for the shortest legal time.
