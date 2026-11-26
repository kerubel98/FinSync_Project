# State machines, ledger accounts, QR token

## PaymentRequest
DRAFT -> PENDING_APPROVAL (`submitForApproval`) -> ISSUED (`approve`, merchant only)
DRAFT -> ISSUED (`issueWithoutApproval`, only if policy does not require approval)
DRAFT -> ASSIGNED (`assignTo`, merchant-created only) -> ISSUED (`issueFromAssigned`, assigned cashier only)
ISSUED -> PAID (`markPaid`, rejects after expiry) -> SETTLED (`markSettled`)
ISSUED -> EXPIRED (`expire`); ASSIGNED or ISSUED -> CANCEL_REQUESTED (`requestCancel`) -> CANCELLED (`approveCancel`, merchant only)

## DeliveryOrder
REQUESTED -> FUNDS_LOCKED (`confirmLock`: lock must equal items + delivery + service fee) -> MERCHANT_CONFIRMED (`merchantConfirm`, QR created)
-> PICKED_UP (`pickUp`) -> DELIVERED (`scanDelivery`) -> SETTLED (`settle`, returns splits)
Cancel: REQUESTED or FUNDS_LOCKED -> CANCELLED (`cancelByPayer`); MERCHANT_CONFIRMED or PICKED_UP -> CANCEL_REQUESTED (`requestCancel`) -> CANCELLED (`approveCancel`, merchant only).
Providers see an order only in MERCHANT_CONFIRMED.

## Ledger accounts
Merchant journal: RECEIVABLE, SALES, BANK. Cashier journal: PENDING_COLLECTION (asset), DUE_TO_MERCHANT (liability).
| Event | Merchant | Cashier |
|---|---|---|
| Assigned or approved | Dr RECEIVABLE, Cr SALES | Dr PENDING_COLLECTION, Cr DUE_TO_MERCHANT |
| Settled | Dr BANK, Cr RECEIVABLE | Dr DUE_TO_MERCHANT, Cr PENDING_COLLECTION |
| Cancelled | Dr SALES, Cr RECEIVABLE | Dr DUE_TO_MERCHANT, Cr PENDING_COLLECTION |
Every entry must balance. The entry `ref` is the payment id.

## QR token
`base64url(payload).signature`. Payment payload: `{k:"PAYMENT", ref:paymentId, mid:merchantId, n:nonce, iat, exp}`.
Item payload: `{k:"ITEM", ref:itemId, mid:merchantId}`; no price, no expiry. Delivery payload: `{oid, n, iat, exp}`.
HMAC is for development. Production needs asymmetric signing so the payer app can verify offline.

## HTTP API
Not defined yet for the v2 services. Define request and response shapes with the first controller and record them here.
