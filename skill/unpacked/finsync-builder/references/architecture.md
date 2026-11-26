# Architecture (v2)

| Service | Responsibility |
|---|---|
| user-service | Registration, KYC, roles, `LinkedBankAccount` (bank approval), `PaymentLimit`, `KYCPack` |
| bank-gateway-service | `IPaymentRail`: account approval, pay, lock, release, split settlement. `EthSwitchGateway` (real, unimplemented) and `InMemoryPaymentRail` (dev) |
| merchant-service | `Merchant` (TIN), `MerchantAccount`, `Cashier`, `CashierEligibility`, `GovernancePolicy`, `Inventory`, `DiscountOffer` |
| payment-service | `PaymentRequest` state machine, `QRTokenService` (payment and item tokens) |
| ledger-service | `Journal`, `PaymentPosting`, `EndOfDayClose`, `ReconciliationService` |
| delivery-service | `DeliveryOrder`, `FundLock`, `DeliveryQR` |
| tax-gateway-service | `ITaxAuthority`: TIN verification, sale reporting, notices |
| catalog-service | Shops, market, feed, deep links (Phase 2, stub) |
| ai-service, ad-service | Recommendations, campaigns (Phase 4, stub) |

## Flows
- **Item QR (retail):** payer scans an item token; price is read live from inventory; pays the merchant directly.
- **Assigned payment (restaurant):** merchant registers the order and assigns a pending payment to a waiter; the waiter
  taps it to get a QR; payer pays; both books reconcile.
- **Cashier cart (retail):** cashier picks inventory items; governance decides whether merchant approval is needed;
  the entry reaches the merchant's books on approval.
- **Delivery:** request, lock at the payer's bank (items + delivery + service fee), merchant confirms (QR created, order
  visible to providers), provider picks up, payer scans at the location, lock splits to merchant, provider and fees.
- **Pay Later:** a stored payable with payment details and customer information, sendable in both directions (not built).

## Datastores
PostgreSQL for journals (ACID, balance checks), users, merchants, inventory. Redis for nonce and rate state. Kafka for
asynchronous events. Cassandra was removed.
