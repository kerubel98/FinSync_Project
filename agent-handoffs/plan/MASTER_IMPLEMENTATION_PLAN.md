# FinSync Master Implementation Plan (v3.1)

**Version:** 3.1  
**Last Updated:** 2026-11-26  
**Aligned With:** [`ARCHITECTURE.md` (v3.1)](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/architecture/ARCHITECTURE.md) | [`PLAN-JAVA-BACKEND-FULL-MIGRATION-2026-11-26.md`](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/plan/PLAN-JAVA-BACKEND-FULL-MIGRATION-2026-11-26.md)

---

## 1. Architectural Baseline (v3.1)
- **Non-Custodial Custody Model (INV-1):** Banks hold all user and settlement deposits; EthSwitch coordinates the rails and holds the settlement account at a participating bank. FinSync never holds deposits or acts as a custodial bank.
- **Prepaid Payer Wallet & Dual Pull Rails:** Users fund a spendable `PAYER_BALANCE` (mirroring funds moved to EthSwitch's settlement account) via two independent pull routes (**NPG Card Pull** and **IPS Digital Account Pull**), pay merchants via **Payment Push** with two over-payment guards, and settle on a **T+1** cycle.
- **App-State Delivery Escrow (INV-7):** Delivery holds (`WAITING_DELIVERY`) are purely app-layer state transitions; no bank hold or EthSwitch request is sent until GPS-verified QR scan ($\le 100\text{m}$) or 24-hour timeout.
- **Enterprise Java 21 & Spring Boot 3.3 Backend Consolidation:** To guarantee national banking precision, eliminate floating-point drift (INV-6), and achieve enterprise-grade concurrency via Virtual Threads (Project Loom), all backend services are consolidated from TypeScript prototypes to a unified Java 21 / Spring Boot 3.3 multi-module architecture under `backend/`.

---

## 2. 28-Month Phased Roadmap

### Phase 0: Foundations & Sandbox Verification (Months 1–3)
- Validate `IPaymentRail` contracts (`pay`, `lockFunds`, `settleLock`) and EthSwitch sandbox connectivity.
- Provision AWS VPC / Local Hybrid infrastructure via Terraform; establish mTLS and private subnets.
- Complete NBE regulatory filing and Ethiopian Personal Data Protection compliance clearance.

### Phase 1: Core Payments, Dual-Route Fund Pull & Double-Entry Ledger (Months 4–10)
- **Core Infrastructure & Security:**
  - Implement HTTP layer, PostgreSQL relational schemas, Redis nonce/idempotency cache, and Kafka transactional outbox.
  - Upgrade QR signing from HMAC to Asymmetric ECDSA P-256 (`secp256r1`) with AWS KMS / CloudHSM (INV-4).
- **Dual-Route Fund Pull (Payer Wallet Top-Up):**
  - **Route A — NPG (Card Pull):** Synchronous ATM card `PAN + CVV` pull via `NPGCardTokenizer` (tokenize-on-entry; raw card data never stored or logged) and `IPaymentRail.pullFundsNPG()`.
  - **Route B — IPS (Digital Account Connect + Pull):** One-time KYC pack dispatch → bank authentication → redirect callback → AES-256-GCM encrypted `connectionToken` (`ConnectedAccount`), followed by async account-to-account pulls (`IPaymentRail.pullFundsIPS()`) confirmed via HMAC-SHA256 webhook.
  - **EthSwitch-Authorized Credit:** `ledger-service` credits `PAYER_BALANCE` (`DR ETHSWITCH_FLOAT / CR PAYER_BALANCE`) only upon verifying an EthSwitch RS256 authority JWT and `pullRef` idempotency.
- **Payment Push, Over-Payment Guards & T+1 Settlement:**
  - Dispatch merchant payments via `IPaymentRail.paymentPush()` strictly to authorized `MerchantAccount` destinations (INV-2) using catalog-derived prices (INV-3).
  - Enforce **Guard 1** (ledger `PAYER_BALANCE` pre-check) and **Guard 2** (single-use `paymentRef` nonce in Redis + EthSwitch).
  - Reconcile T+1 EthSwitch settlement webhooks (`DR MERCHANT_PAYABLE / CR ETHSWITCH_SETTLEMENT`) under PostgreSQL $\sum \text{Debits} = \sum \text{Credits} \neq 0$ (INV-6).
- **Merchant & Cashier Operations:**
  - Deploy Item QR, Assigned Restaurant Payment, Cashier Cart with `strict`/`loose` `GovernancePolicy`, and Cashier Separation of Interest (INV-5).
  - Complete closed beta with 50 merchants across Addis Ababa.

### Phase 2: Digital Commerce & Tax Gateway (Months 11–16)
- Launch virtual merchant storefronts and shared deep links (TikTok / Instagram cards).
- Integrate Ministry of Revenues (MOR) electronic sales tax reporting (`ITaxAuthority`) and TIN verification.

### Phase 3: Delivery Escrow & Pay Later (Months 17–22)
- Deploy `DeliveryOrder` state machine (`WAITING_DELIVERY`) as an **app-layer escrow guard** — no bank-level fund lock or EthSwitch call at order placement; `PAYER_BALANCE` is debited and payment pushed to EthSwitch only upon geofenced delivery QR confirmation ($\le 100\text{m}$, INV-7) or 24-hour timeout policy.
- Deploy Pay Later structured receivable agreements.

### Phase 4: AI Intelligence & Ecosystem Scale (Months 23–28)
- Deploy `TrustGraph` behavioral fraud models and `AdvertiserCampaign` ad platform.
- Full nationwide expansion across major Ethiopian urban centers.

---

## 3. Architecture & Invariant Alignment Matrix

| Phase | Target Services | Architecture v3.1 Flows | Governing Invariants |
|:---|:---|:---|:---|
| **Phase 0** | All 7 core services | `IPaymentRail` sandbox baseline | INV-1 through INV-7 |
| **Phase 1** | `user-service`, `bank-gateway-service`, `payment-service`, `ledger-service`, `merchant-service` | Flow 1 (NPG Card + IPS Digital Pull), Flow 2 (Payment Push + 2 Guards), Flow 4 (T+1 Settlement) | INV-1, INV-2, INV-3, INV-4, INV-5, INV-6 |
| **Phase 2** | `merchant-service`, `tax-gateway-service`, `catalog-service` | Merchant storefront & MOR fiscal reporting | INV-2, INV-3, INV-6 |
| **Phase 3** | `delivery-service`, `payment-service` | Flow 3 (App-State Delivery Escrow, 24h timeout) | INV-2, INV-4, INV-6, INV-7 |
| **Phase 4** | `ai-service`, `ad-service` | Trust graph & ecosystem scale | INV-1 through INV-7 |

---

## 4. Backend Technology Stack Evolution: Java 21 & Spring Boot 3.3

To ensure enterprise-grade stability, zero floating-point errors, and compliance with national banking standards, the backend code base transitions from prototype Node.js microservices to a consolidated Java 21 / Spring Boot 3.3 multi-module system under `backend/`:

1. **`finsync-common`:** Shared monetary value objects (`Money` wrapping `BigDecimal` scale 2), invariant exceptions, base identifiers.
2. **`finsync-crypto`:** NIST P-256 (`secp256r1`) ECDSA asymmetric token signing/verification (compatible with Flutter client), AES-256-GCM token encryption, peppered HMAC-SHA256 National ID hashing.
3. **`ledger-service`:** Hexagonal double-entry engine, `PostgresJournalRepository`, Payer wallet float, EOD reconciliation (**completed & verified**).
4. **`merchant-service`:** Merchant profiles, cashier anti-collusion eligibility, till session state machine, inventory catalog.
5. **`payment-service`:** Payment request FSM, QR issuing, Redis single-use nonces, transactional outbox with DLQ.
6. **`bank-gateway-service`:** EthSwitch gateway client, NPG card tokenizer, IPS connect redirect, automated ledger forwarder.
7. **`delivery-service`:** Delivery order FSM, geofence validation ($\le 100\text{m}$), bank escrow locks, multi-split settlement.
8. **`tax-gateway-service`:** MOR TIN verification, fiscal receipt generation with 15% VAT calculation.

