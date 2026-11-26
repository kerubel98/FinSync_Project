# Operational Plan: Full Backend Migration to Java 21 & Spring Boot 3.3

**Plan ID:** `PLAN-JAVA-BACKEND-FULL-MIGRATION-2026-11-26`  
**Date:** 2026-11-26  
**Status:** `COMPLETED`  
**Target Services:** `finsync-crypto`, `merchant-service`, `payment-service`, `bank-gateway-service`, `delivery-service`, `tax-gateway-service`, `user-service`  
**Governing Invariants:** `INV-1` through `INV-7` (Focus: `INV-1`, `INV-2`, `INV-3`, `INV-4`, `INV-5`, `INV-6`, `INV-7`)

---

## 1. Executive Summary & Objective

The FinSync platform backend is migrating from prototype Node.js / TypeScript microservices to an enterprise-grade, high-performance, strictly typed Java 21 / Spring Boot 3.3 multi-module architecture under `backend/`.

### Strategic Drivers
1. **Precision & Invariant INV-6 Enforcement:** Elimination of IEEE 754 floating-point inaccuracies in Node.js by standardizing on `com.finsync.common.domain.Money` (wrapping `BigDecimal` scale 2, `RoundingMode.HALF_UP`).
2. **Cryptographic Assurance & Invariant INV-4 Compatibility:** Direct JVM-level NIST P-256 (`secp256r1`) ECDSA asymmetric signing and AES-256-GCM token encryption, maintaining byte-level parity with the Flutter mobile client (`AsymmetricQRVerifier`).
3. **Concurrency & Thread Scaling:** Native Java 21 Virtual Threads (Project Loom) handling high-throughput EthSwitch banking gateway webhooks and transaction queues without reactive callback complexity.
4. **Hexagonal Domain Purity:** Strict encapsulation of domain rules inside immutable entities and value objects, decoupling persistence adapters (`JdbcTemplate` / PostgreSQL) and Web controllers.

---

## 2. Pre-Development Audit & Invariant Checklist

Inspection of [`agent-handoffs/audit/master-audit.md`](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/master-audit.md) identifies:
- **`AUD-PLAT-001` (Caller Auth Verification):** Controllers must verify `sub` claim in caller tokens matching merchant/cashier IDs.
- **`AUD-PLAT-003` (SPKI P-256 OID Verification):** Crypto module must validate curve OID `1.2.840.10045.3.1.7` (`secp256r1`).
- **`AUD-PLAT-013` (National ID Hashing):** National IDs must be hashed using HMAC-SHA256 with an HMAC pepper key before persistence.
- **`AUD-PLAT-015` (Transactional Outbox Retry/DLQ):** Outbox events must support exponential backoff, retry counts, and dead-letter queue routing.

All Java ports must preserve and satisfy these security requirements.

---

## 3. Architecture & Target Multi-Module Layout

The Java backend root is located at `backend/` and managed by a root `pom.xml`:

```
backend/
├── pom.xml                                  (Parent POM: Java 21, Spring Boot 3.3.0, Postgres, JUnit 5)
├── finsync-common/                          (Shared Money VO, Invariant Exceptions, Identifiers)
├── finsync-crypto/                          (NIST P-256 ECDSA, AES-256-GCM, Peppered Hashing)
├── ledger-service/                          (Hexagonal Double-Entry Engine, Payer Balance, EOD Reconciliation)
├── merchant-service/                        (Merchants, Cashiers, Till Sessions, Inventory, Governance)
├── payment-service/                         (Payment Requests, QR Tokens, Outbox/DLQ, Redis Nonces)
├── bank-gateway-service/                    (EthSwitch Client, NPG Tokenizer, IPS Account Connect)
├── delivery-service/                        (Delivery FSM, Geofencing, Delivery Escrow Holds)
└── tax-gateway-service/                     (MOR TIN Validation, Fiscal Invoicing)
```

---

## 4. Phased Implementation Roadmap

### Phase 1: Cryptographic Foundation & Merchant Operations (Completed)
- **Module `finsync-crypto`:**
  - `AsymmetricQRTokenService`: NIST P-256 KeyPair generation, SPKI PEM export/import, ECDSA signature generation (`SHA256withECDSA`), and QR token parsing/verification (`payloadBase64.signatureBase64`).
  - `AESGCMCrypto`: AES-256-GCM encryption/decryption with random 12-byte IV for banking connection tokens.
  - `NationalIdHasher`: Peppered HMAC-SHA256 hasher for user privacy compliance (`AUD-PLAT-013`).
  - JUnit 5 test suite verifying token roundtrips, tampered signatures, and expired tokens.
- **Module `merchant-service`:**
  - **Domain:** `Merchant`, `MerchantAccount`, `Cashier`, `CashierEligibility` (Anti-collusion separation of interest INV-5), `TillSession` (FSM, Cash Drops, Sales, Reconciliation), `InventoryItem`, `GovernancePolicy`.
  - **Infrastructure:** `PostgresMerchantRepository` with Spring `JdbcTemplate` / raw SQL supporting atomic till sessions and inventory lookups (`IPriceSource`).
  - **Web/REST:** `MerchantController` on port `:3004` matching all existing API contracts.
  - JUnit 5 tests covering business logic, till reconciliation, and HTTP endpoints.

### Phase 2: Payment Engine, QR Nonces & Transactional Outbox (Completed)
- **Module `payment-service`:**
  - **Domain:** `PaymentRequest` FSM (`DRAFT`, `PENDING_APPROVAL`, `ASSIGNED`, `ISSUED`, `PAID`, `SETTLED`, `EXPIRED`, `CANCEL_REQUESTED`, `CANCELLED`), `LineItem`, `IPriceSource`. Enforces `INV-2` (Beneficiary lockdown), `INV-3` (Price authority), `INV-6` / `AUD-PLAT-020` (`Money` arithmetic).
  - **Infrastructure:**
    - `RedisNonceStore`: Distributed single-use nonce consumption (`INV-4`).
    - `PostgresOutboxRepository`: Transactional outbox with exponential backoff and routing to `outbox_dlq` on $\ge 5$ failures (`AUD-PLAT-015`).
    - `PostgresPaymentRepository`: JdbcTemplate persistence for payment requests.
  - **Web/REST:** `PaymentController` on port `:3003`:
    - Public key distribution (`/api/v1/payments/public-key`)
    - Payment request creation with `INV-2` and `INV-3` validation
    - Submission, approval, and QR issuance (`INV-4`)
    - `/pay` route enforcing Asymmetric QR cryptographic verification, Bearer auth for `WALLET`, **Guard 1** (payer balance pre-check), **Guard 2** (single-use paymentRef nonce check), wallet debit and payment push.
  - JUnit 5 and Spring MockMvc test suite: 7/7 tests pass.

### Phase 3: Banking Gateway, NPG Card & IPS Digital Account Pull (Completed)
- **Module `bank-gateway-service`:**
  - Implemented `IPaymentRail` (DIP), `EthSwitchGateway` (simulated sandbox, HMAC webhook verification), and `NPGCardTokenizer` (sanitize-on-entry for PAN/CVV/expiry).
  - Implemented `BankGatewayController` on port `:3002` (`/api/v1/npg/tokenize`, `/api/v1/npg/pull`, `/api/v1/ips/connect`, `/api/v1/ips/pull`, `/api/v1/bank/payment-push`, `/api/v1/bank/lock`, `/api/v1/bank/settle-split`, `/api/v1/bank/unlock`).
  - Verified in `BankGatewayControllerTest.java` (4/4 tests pass).
- **Module `user-service`:**
  - Implemented Domain: `Role`, `KYCStatus`, `ProofType`, `ZKProof`, `KYCPack`, `User` (peppered National ID hashing AUD-PLAT-013), `LinkedBankAccount`, `ConnectedAccount` (encrypted at rest with AES-256-GCM), `PullRequest` FSM (`PENDING`, `AUTHORIZED`, `SUCCEEDED`, `FAILED`).
  - Implemented Persistence: `PostgresUserRepository`, `PostgresPullRepository`.
  - Implemented Web Layer: `UserController` on port `:3001` (`/api/v1/users`, `/kyc-pack`, `/accounts/linked`, `/connect/initiate`, `/connect/callback`, `/pull/npg`, `/pull/ips`, `/pulls`).
  - Verified in `UserTest.java`, `ConnectedAccountTest.java`, `UserControllerTest.java` (6/6 tests pass).

### Phase 4: Delivery Escrow, Geofencing & Tax Invoicing (Completed)
- **Module `delivery-service`:**
  - Implemented Domain: `DeliveryOrder` Aggregate Root FSM (`REQUESTED`, `FUNDS_LOCKED`, `MERCHANT_CONFIRMED`, `PICKED_UP`, `DELIVERED`, `SETTLED`, `CANCEL_REQUESTED`, `CANCELLED`), `GeofenceValidator` (Haversine geodesic formula $\le 100\text{m}$ radius INV-7), `DeliveryQR` (HMAC-SHA256 asymmetric-ready single-use token issuance & independent consumption to protect against remote code burns), `Fees`, `Split`, `FundLock`.
  - Implemented Ports & Infrastructure: `IDeliveryRepository`, `InMemoryDeliveryRepository`, `IEscrowGatewayClient`, `DefaultEscrowClient`.
  - Implemented Web Layer: `DeliveryController` on port `:3006` (`/health`, `/api/v1/deliveries`, `/{orderId}`, `/{orderId}/merchant-confirm`, `/{orderId}/pickup`, `/{orderId}/scan`, `/{orderId}/settle`).
  - Verified in `DeliveryOrderTest.java` and `DeliveryControllerTest.java` (8/8 tests pass).
- **Module `tax-gateway-service`:**
  - Implemented Domain: `ITaxAuthority`, `InMemoryTaxAuthority` (with predefined commercial enterprise registries), `TinResult`, `SaleReport`, `TaxNotice`.
  - Implemented Web Layer: `TaxGatewayController` on port `:3007` (`/health`, `/api/v1/tax/tin/verify`, `/api/v1/tax/sales` with 15% standard Ethiopian VAT and unique fiscal receipt numbers `MOR-{timestamp}-{hex}`, `/api/v1/tax/notices/{tin}`).
  - Verified in `TaxAuthorityTest.java` and `TaxGatewayControllerTest.java` (6/6 tests pass).

### Phase 5: Verification & Full Backend Parity (Completed)
- Executed full containerized multi-module build via `docker build -t finsync-backend-test backend`.
- Verified 100% BUILD SUCCESS across all 9 backend modules with **48/48 tests passing and zero failures**:
  1. `finsync-common` (SUCCESS)
  2. `finsync-crypto` (SUCCESS)
  3. `ledger-service` (SUCCESS)
  4. `merchant-service` (SUCCESS)
  5. `payment-service` (SUCCESS)
  6. `bank-gateway-service` (SUCCESS)
  7. `user-service` (SUCCESS)
  8. `delivery-service` (SUCCESS)
  9. `tax-gateway-service` (SUCCESS)

---

## 5. Verification Gate & Commands
1. **Containerized Build:**
   ```bash
   docker build -t finsync-backend-test backend
   ```
2. **Local Maven Verification:**
   ```bash
   mvn clean test
   ```
3. **Audit Verification:**
   Execute `/audit` upon completion of each stage to maintain zero open defects.
