# Security rules and risks

## Fixed rules (enforced in code, not configurable)
1. Destination is a registered `MerchantAccount`; a cashier is never a beneficiary (`PaymentRequest.create`).
2. Amounts come from inventory; callers never supply prices.
3. Cancellation after handover needs the merchant (`approveCancel`).
4. Payment QR tokens are signed, timestamped, expiring and single-use; item tokens carry only references.
5. Cashier eligibility: no unrelated business or account (needs a platform-wide ownership lookup AND one identity per person).
6. Journals are append-only and must balance.
7. Delivery scan: check status, payer, signature, expiry, order and location before consuming the code.

## Governance (configurable, audited)
Cart creation, approval threshold, cashier limit, discount authority, QR expiry (30-900 s). Strict is the default.

## Residual risks
- A cashier can show a fake QR made outside the app. Mitigation: the payer app shows the verified merchant name from the signed token and warns on unverifiable codes.
- A sticker over an item QR. Mitigation: verified merchant name on the payer's screen; physical checks.
- Several accounts per person defeats the cashier rule. Needs unique KYC (one national ID, one user).
- Limits checked only on the phone can be bypassed. Enforce on the server and, if possible, at the bank.
- Sale data sent to the tax authority is sensitive: legal review of scope and retention.
- Lock with no merchant confirmation could hold funds indefinitely: add a timeout (not built).

## Always
Hash the National ID (use a keyed hash in production). Never store full account numbers. Log governance changes.
