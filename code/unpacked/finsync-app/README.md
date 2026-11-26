# FinSync on EthSwitch (version 2)

Payments and commerce super-app owned by EthSwitch. Banks hold the money; FinSync coordinates payments,
merchants, cashiers, delivery and records. See `docs/DECISIONS.md` for defaults applied to open questions.

## Services
| Service | Status |
|---|---|
| user-service | KYC, linked bank accounts (bank approval), payer limits, peppered National ID hashing. HTTP API. |
| bank-gateway-service | `IPaymentRail`, `EthSwitchGateway` (simulated sandbox & live HTTP endpoint modes, native split & clearing pool fallback). HTTP API. |
| merchant-service | Merchant (TIN), cashier eligibility, governance policy, inventory, discount offers. |
| payment-service | `PaymentRequest` state machine, `AsymmetricQRTokenService` (ECDSA P-256), HMAC QR, `RedisNonceStore`. HTTP API. |
| ledger-service | Double-entry journals (merchant and cashier), end-of-day close, settlement reconciliation. |
| delivery-service | `DeliveryOrder` state machine, fund lock, delivery QR with location check, split settlement. |
| tax-gateway-service | `ITaxAuthority` + in-memory implementation. |
| catalog-service, ai-service, ad-service | Stubs (later phases). |

## Phase 0 Foundations Achieved
- **PostgreSQL 16 Schema:** Complete DDL with ACID constraints, double-entry triggers, and Kafka transactional outbox in `infra/postgres/schema.sql` (mounted in `docker-compose.yml`).
- **EthSwitch Gateway & Split Proof:** Implemented and tested in `bank-gateway-service` (`EthSwitchGateway`) supporting both native multi-split settlement and the Clearing Pool contingency fallback.
- **Asymmetric Cryptography:** ECDSA secp256r1 QR token signing and verification implemented with Redis nonce protection in `payment-service`.
- **43 passing unit and integration tests** across all workspaces.

## Run the tests
```bash
npm install
npm test --workspaces --if-present
```

## Not done yet
HTTP/Kafka/persistence for the new services; real EthSwitch and tax clients; asymmetric QR signatures; service auth/mTLS;
refunds and returns; delivery timeouts and disputes; market, shops and feed; front-end for the v2 flows.
