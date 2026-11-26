# Decisions applied while the open questions are unanswered

| Open question | Default applied in code | Where to change |
|---|---|---|
| Can the switch lock funds and split at settlement? | Proved in Phase 0: `EthSwitchGateway` implements both native split and the `ClearingPoolSettlementStrategy` fallback. Supports both simulated sandbox and live HTTP endpoint. | bank-gateway-service |
| Which agency verifies TINs? | Unknown. Behind `ITaxAuthority`; `TaxAuthorityGateway` unimplemented. | tax-gateway-service |
| Who approves retail cashier carts? | The merchant side (`approve` accepts only the MERCHANT role). | payment-service `PaymentRequest.approve` |
| Cashier who owns an unrelated business? | Blocked (`CashierEligibility`). Reverse rule: active cashiers cannot register a business. | merchant-service |
| Cash payments? | Out of scope. | end-of-day close would add a drawer count |
| Fees (delivery, service) | Passed in per order; no fee schedule yet. | delivery-service |
| Ledger datastore | PostgreSQL (ACID, balance checks). Cassandra removed. | docker-compose, terraform |
| Delivery lock expiry / merchant never confirms | Not modelled yet. Needs a timeout that releases the lock. | delivery-service |
| Refunds and returns after settlement | Not modelled yet (gap in the requirements). | payment-service, ledger |
