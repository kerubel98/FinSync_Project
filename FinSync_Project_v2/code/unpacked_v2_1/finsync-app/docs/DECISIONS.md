# Decisions applied while questions are open

| Open question | Default applied in code | Where to change |
|---|---|---|
| Can the switch lock a top-up, settle part of it many times, split, and release the rest? | Assumed yes behind `IPaymentRail`. `EthSwitchGateway` is unimplemented; `InMemoryPaymentRail` models it. | bank-gateway-service |
| Can unused balance be released to the bank? | Yes, by whole lock, and never below held reserves (`BalanceService.releaseUnused`). | balance-service |
| How long does a top-up lock last at the bank? | Placeholder 365 days (`lockTtlDays`). Unknown. | balance-service |
| Delivery hold | A reserve inside the balance (`BalanceReserve`), not a second bank lock. | balance-service, delivery-service |
| Who makes the handover code? | Either side. The other side scans it; a scan alone never pays; the customer approves after seeing the item photo. | delivery-service |
| What do couriers see before picking an order? | Areas, fee and item summary only. Full drop-off address only after dispatch. | `portalView`, `courierView` |
| Code lifetimes | Pickup 4 hours, handover 15 minutes (constructor defaults). | `DeliveryOrder` |
| Which agency verifies TINs? | Unknown. Behind `ITaxAuthority`. | tax-gateway-service |
| Retail cart approval | Merchant side only. | `PaymentRequest.approve` |
| Cashier who owns an unrelated business | Blocked. | `CashierEligibility` |
| Cash | Out of scope. | |
| Fees | Passed in per order; no fee schedule. | delivery-service |
| Ledger datastore | PostgreSQL. | |
| Merchant never answers / dispute | Not modelled (reserve stays held; `DISPUTED` is a dead end). | delivery-service |
| Payout fails half way | Account is flagged and spending stops; no automatic retry. | balance-service |
| Refunds and returns | Not modelled. | |
