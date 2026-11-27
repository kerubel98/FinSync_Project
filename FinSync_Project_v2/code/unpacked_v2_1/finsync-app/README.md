# FinSync on EthSwitch (version 2.1)

Payments and commerce super-app owned by EthSwitch. Customers top up a FinSync balance that is locked at their bank;
payments and delivery reserves draw from it, and paying straight from a bank is also possible.
See `docs/DECISIONS.md` for defaults applied to open questions.

## Services
| Service | Status |
|---|---|
| user-service | KYC, linked bank accounts (bank approval), payer limits. HTTP API for registration and KYC only. |
| bank-gateway-service | `IPaymentRail`: lock a top-up, settle from the lock many times, release the remainder. In-memory rail for dev. Real EthSwitch client NOT implemented. |
| balance-service | Customer balance (top-ups, bank locks, delivery reserves), payouts, release, daily match against the bank. |
| merchant-service | Merchant (TIN), cashier eligibility, governance policy, inventory, discount offers. |
| payment-service | Signed timestamped single-use QR tokens, item QR, `PaymentRequest` state machine, paid from balance or bank. |
| ledger-service | Double-entry journals (merchant and cashier), end-of-day close, settlement reconciliation. |
| delivery-service | `DeliveryOrder` state machine (order box to approval), pickup and handover codes, item photo, area-only portal view, tracking. |
| notification-service | `INotifier` and delivery messages (dispatch, handover). In-memory only. |
| tax-gateway-service | `ITaxAuthority` + in-memory implementation. Real client NOT implemented. |
| catalog-service, ai-service, ad-service | Stubs (later phases). |

All of this is **domain code with unit tests (51)**. There is no HTTP layer (except user-service registration), persistence,
Kafka wiring, service authentication, real map or push provider, or photo storage yet.

## Run the tests
```bash
npm install
npm test --workspaces --if-present
```

## Not done yet
HTTP/Kafka/persistence; real EthSwitch and tax clients; asymmetric code signing; auth/mTLS; refunds and returns; dispute
resolution and timeouts (a stuck reserve is not auto-released); retry of half-failed payouts; market, shops and feed;
Pay Later; notification delivery; live location transport.
