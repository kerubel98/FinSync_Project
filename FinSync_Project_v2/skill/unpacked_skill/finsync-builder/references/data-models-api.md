# State machines, ledger accounts, codes

## DeliveryOrder
REQUESTED -> RESERVED (`reserve`, amount must equal items + delivery + service fee)
RESERVED -> ACCEPTED (`accept`, merchant) | DECLINED (`decline`, merchant, returns reserve id)
ACCEPTED -> ASSIGNED (`assign`) -> PICKUP_PREPARED (`preparePickup`: photo + item ID, returns pickup code)
-> DISPATCHED (`dispatch`: merchant scans pickup code) -> IN_TRANSIT (`startTransit`)
-> HANDOVER_STARTED (`startHandover`: other side scans a handover code at the drop-off place)
-> APPROVED (`approve`, customer) -> SETTLED (`settle`, returns reserve id and splits) ; or -> DISPUTED (`dispute`, customer)
Cancel: REQUESTED or RESERVED -> CANCELLED (`cancelByCustomer`); ACCEPTED..IN_TRANSIT -> CANCEL_REQUESTED (`requestCancel`) -> CANCELLED (`approveCancel`, merchant only). Cancel paths return the reserve id to release.
Portal view only in ACCEPTED. Full drop-off address in `courierView` only after dispatch.

## PaymentRequest
DRAFT -> PENDING_APPROVAL -> ISSUED (merchant approves) ; DRAFT -> ISSUED (policy allows) ; DRAFT -> ASSIGNED -> ISSUED (assigned cashier)
ISSUED -> PAID (`markPaid(payer, source)`; not after expiry) -> SETTLED ; ISSUED -> EXPIRED ; ASSIGNED or ISSUED -> CANCEL_REQUESTED -> CANCELLED (merchant)

## Balance
`total` = what is left across bank locks. `reserved` = held reserves. `available = total - reserved`.
Top-up: REQUESTED -> LOCKED or FAILED. Spend and payout reduce locks oldest first and call `settleFromLock` per lock.
If a payout fails after some locks settled, the account is flagged (`needsAttention`) and spending stops.
Release is by whole lock and only if held reserves stay covered.

## Ledger accounts
Merchant: RECEIVABLE, SALES, BANK. Cashier: PENDING_COLLECTION, DUE_TO_MERCHANT. Every entry balances; ref = payment id.

## Codes
`base64url(payload).signature`. Payment QR: `{k:PAYMENT, ref, mid, n, iat, exp}`. Item QR: `{k:ITEM, ref, mid}` (no price).
Delivery codes: `{k:PICKUP|HANDOVER, oid, by:COURIER|CUSTOMER, n, iat, exp}`. HMAC is for development only.

## HTTP API
Not defined yet for the v2.1 services. Record shapes here with the first controller.
