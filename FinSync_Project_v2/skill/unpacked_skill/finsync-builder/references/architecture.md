# Architecture (v2.1)

| Service | Responsibility |
|---|---|
| user-service | Registration, KYC, roles, `LinkedBankAccount`, `PaymentLimit`, `KYCPack` |
| bank-gateway-service | `IPaymentRail`: approval, pay, lock a top-up, settle from the lock (many times, many recipients), release remainder, read remainder |
| balance-service | `BalanceAccount`, `TopUp`, `BalanceReserve`, `BalanceService` (top up, pay, pay reserve, release, daily match) |
| payment-service | `PaymentRequest`, `QRTokenService`; paid from balance or bank |
| merchant-service | `Merchant`, `MerchantAccount`, `Cashier`, `CashierEligibility`, `GovernancePolicy`, `Inventory`, `DiscountOffer` |
| ledger-service | `Journal`, `PaymentPosting`, `EndOfDayClose`, `ReconciliationService` |
| delivery-service | `DeliveryOrder`, `CodeService`, `ItemPhoto`, `TrackingSession` |
| notification-service | `INotifier`, `DeliveryNotifications` |
| tax-gateway-service | `ITaxAuthority` |
| catalog, ai, ad | Stubs |

## Flows
- **Top-up:** customer chooses an approved bank and confirms with a PIN; the bank locks the amount; the balance records the lock.
- **Spend:** a payment settles part of one or more locks (oldest first) to the merchant. Direct bank payment skips the balance.
- **Delivery:** order lands in the merchant's order box and the amount is reserved in the balance; merchant accepts; the
  order shows in the delivery portal; a courier picks it (or it is assigned) into their delivery box; at pickup the courier
  records an item photo and item ID and makes a pickup code; the merchant scans it (dispatch, customer notified); live
  tracking runs; at handover either side shows a code and the other scans it; the customer sees the item photo and
  approves; the reserve is paid to merchant, courier and fees.
- **Pay Later:** a stored payable, either direction (not built).

## Datastores
PostgreSQL for journals, balance and users; Redis for one-time code state and live location; object storage for item
photos; Kafka for events. Cassandra is not used.
