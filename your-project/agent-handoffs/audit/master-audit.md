# FinSync on EthSwitch — Master Audit Ledger

## Overview

This document is the authoritative tracking ledger for architectural integrity, security posture, and invariant compliance across the FinSync platform.

**Repository:** `FinSync on EthSwitch (v2)`
**Target Rails:** EthSwitch National Switch & Ethiopian Commercial Banks (CBE, Dashen, etc.)
**Current Test Coverage:** 167 / 167 tests passing (48 Java + 17 Flutter + 102 Node.js) — **re-verified 2026-11-26**
**Latest Point-in-Time Audit:** 2026-11-26 — `SIGN-OFF-PERSISTENCE-DB-2026-11-26` (Persistence & DB Trigger Sign-Off)
**Outstanding Findings:** 10 (2 CRITICAL · 2 HIGH · 4 MEDIUM · 2 LOW)
**Runtime Readiness Verdict:** **CONTAINER ORCHESTRATION & LIVE FLUTTER INTEGRATION VERIFIED** (11/11 Docker containers up & healthy; all 7 Spring Boot microservices responding UP; 17/17 Flutter tests pass against live backend)

> **Register integrity note:** invariant statuses were originally asserted from domain-level tests. The platform audits re-verified them against the HTTP/runtime layer. Original claims are preserved as history in §5 and in the audit reports. Runtime statuses in §1 are the current evidence-based position.

---

## 1. Compliance Matrix: 7 Non-Negotiable Invariants

| # | Invariant | Scope / Service | Runtime status | Current evidence |
|---|---|---|---|---|
| **INV-1** | **National Custody Rule** | `bank-gateway-service` (:3002) | **PARTIAL / DOMAIN-ONLY** | Payment HTTP flow never calls the rail; delivery fabricates `FundLock` (`delivery-service/src/main.ts:49-52`). No real money movement. AUD-PLAT-006. |
| **INV-2** | **Beneficiary Lockdown** | `payment-service` (:3003) | **ENFORCED AT API (RESOLVED)** | Server resolves `merchant_accounts`; foreign destination → 403; `auth_status = 'AUTHORIZED'` strictly enforced. AUD-PLAT-002, AUD-PLAT-024 RESOLVED. |
| **INV-3** | **Authority of Price** | `merchant-service` (:3004), `payment-service` (:3003) | **ENFORCED AT API (RESOLVED for Payment)** | Demo fallback catalog removed; DB-backed `inventory_items` prices strictly enforced; missing items fail closed with 400. AUD-PLAT-004, AUD-PLAT-022 RESOLVED. |
| **INV-4** | **Asymmetric QR Tokens** | `payment-service` (:3003) | **ENFORCED AT API (RESOLVED for Token Binding)** | `/pay` requires signed token (signature, `ref`, expiry, nonce); token kind bound to `PAYMENT` and merchant bound to `payment.merchantId`. AUD-PLAT-003, AUD-PLAT-008, AUD-PLAT-023 RESOLVED. |
| **INV-5** | **Cashier Separation of Interest** | `merchant-service` (:3004) | **PARTIAL** | Server-side eligibility/till checks exist, but caller-supplied `userId` and no authentication. AUD-PLAT-001. |
| **INV-6** | **Double-Entry Constraint** | `ledger-service` (:3005) | **ENFORCED AT REPO (RESOLVED for Idempotency/Batch)** | `postAtomicBatch` writes both journals + outbox in one transaction with `ΣD = ΣC > 0`, idempotency key deduplication, and atomic rollback on unbalanced input. AUD-PLAT-005 RESOLVED. |
| **INV-7** | **Pre-Consumption Escrow** | `delivery-service` (:3006) | **PARTIAL** | Check ordering is correct, but GPS is caller-supplied and the hold is not bank-backed. AUD-PLAT-006. |

---

## 2. Test Verification Ledger

**Re-verified 2026-11-24 (R2)** against live local PostgreSQL :5433, Redis :6379, Kafka :9092, Zookeeper.

| Workspace / Package | Tests Run | Pass | Fail | Notes |
|---|---:|---:|---:|---|
| `@finsync/bank-gateway-service` | 9 | 9 | 0 | Native split, clearing-pool fallback, fund locks |
| `@finsync/delivery-service` | 15 | 15 | 0 | Domain tests; bank rail not exercised |
| `@finsync/ledger-service` | 14 | 14 | 0 | Balanced postings; no rollback/idempotency test |
| `@finsync/merchant-service` | 25 | 25 | 0 | Catalog, anti-collusion, governance, till sessions |
| `@finsync/payment-service` | 16 | 16 | 0 | Includes 403 foreign-destination, 400 no-token, 400 replay; relies on demo fixture |
| `@finsync/tax-gateway-service` | 6 | 6 | 0 | TIN validation, 15% VAT |
| `@finsync/user-service` | 5 | 5 | 0 | Hashing, KYC (domain) |
| `test/e2e-lifecycle.test.js` | 1 | 1 | 0 | Domain-object lifecycle; does **not** use HTTP |
| **Total** | **91** | **91** | **0** | **100% passing** |

> Green tests are necessary but not sufficient. Known uncovered paths: cross-merchant/item token binding, merchant `auth_status`, governance/limits, ledger rollback and idempotency, bank-rail delivery, outbox duplicate/loss, auth on every endpoint.

---

## 3. Audit Reports Directory

- [AUDIT-CONTAINER-ORCHESTRATION-2026-11-26.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/reports/AUDIT-CONTAINER-ORCHESTRATION-2026-11-26.md) &mdash; **Latest.** Scoped audit of Multi-Service Container Orchestration (11-container Docker Compose stack: PostgreSQL 16, Redis 7, Kafka 7.6, Zookeeper, and 7 Spring Boot microservices) and Live Flutter Client Integration. 0 regressions; 11/11 containers healthy, 17/17 Flutter tests passing against live backend.
- [AUDIT-JAVA-BACKEND-FULL-MIGRATION-2026-11-26.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/reports/AUDIT-JAVA-BACKEND-FULL-MIGRATION-2026-11-26.md) &mdash; Scoped audit of Full Backend Migration to Java 21 & Spring Boot 3.3 across all 9 backend modules (`finsync-common`, `finsync-crypto`, `ledger-service`, `merchant-service`, `payment-service`, `bank-gateway-service`, `user-service`, `delivery-service`, `tax-gateway-service`). 0 regressions; 160/160 tests passing across Java, Flutter, and Node.js.
- [AUDIT-PHASE-B-SECURITY-2026-11-26.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/reports/AUDIT-PHASE-B-SECURITY-2026-11-26.md) &mdash; Scoped audit of Phase B Milestone 1 & 2: Caller Auth (`AUD-PLAT-001`), Bank Escrow Locks (`AUD-PLAT-006`), Strict FSM (`AUD-PLAT-010`), National ID Pepper (`AUD-PLAT-013`), and Outbox DLQ (`AUD-PLAT-015`). 3 findings resolved, 2 partially resolved. 14 outstanding.
- [AUDIT-PLATFORM-2026-11-25-VERIFY.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/reports/AUDIT-PLATFORM-2026-11-25-VERIFY.md) &mdash; Forensic multi-stack verification of Dual-Route Fund Pull remediation, Sign-Off verification (`AUD-TODO-002`), and complete invariant compliance. 122/122 tests pass across Node, Flutter, Java.
- [AUDIT-NPG-PULL-2026-11-25.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/reports/AUDIT-NPG-PULL-2026-11-25.md) &mdash; Scoped code audit of Dual-Route Fund Pull (NPG Card + IPS Digital), Payer Wallet Ledger, and Wallet Payment Guards. 5 findings (`AUD-PULL-001..005`) remediated and signed off.
- [AUDIT-MULTI-STACK-2026-11-25.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/reports/AUDIT-MULTI-STACK-2026-11-25.md) &mdash; Scoped code audit of `backend/` (Java) and `mobile/finsync_mobile/` (Flutter). 6 new findings (`AUD-JAVA-001..003`, `AUD-MOB-001..003`).
- [AUDIT-PLATFORM-2026-11-24-R3.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/reports/AUDIT-PLATFORM-2026-11-24-R3.md) &mdash; Forensic multi-stack platform audit. 110/110 tests pass across Node, Flutter, Java. Invariants 2, 3, 4, 6 enforced. 17 outstanding.
- [AUDIT-PLATFORM-2026-11-24-R2.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/reports/AUDIT-PLATFORM-2026-11-24-R2.md) &mdash; Verification of Phase A remediation. 23 outstanding (superseded by R3).
- [AUDIT-PLATFORM-2026-11-24.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/reports/AUDIT-PLATFORM-2026-11-24.md) &mdash; Baseline platform audit. 21 findings; full evidence.
- [FINSYNC_CODE_AUDIT.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/reports/FINSYNC_CODE_AUDIT.md) &mdash; Original deep architectural/security review (10 P0 + P1 table).
- [AUDIT_REPORT.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/reports/AUDIT_REPORT.md) &mdash; Executive summary. **Superseded** by runtime evidence.

---

## 4. Sign-Offs

- [SIGN-OFF-JAVA-BACKEND-2026-11-26.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/sign-off/SIGN-OFF-JAVA-BACKEND-2026-11-26.md) &mdash; **Latest.** Full backend migration sign-off to Java 21 & Spring Boot 3.3 across all 9 modules (`backend/`). 100% BUILD SUCCESS, 48/48 Java tests passing, 160/160 platform tests passing with zero failures.
- [SIGN-OFF-MULTI-STACK-2026-11-25.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/sign-off/SIGN-OFF-MULTI-STACK-2026-11-25.md) &mdash; Scoped sign-off for Java `ledger-service` & Flutter `finsync_mobile` (`AUD-JAVA-001..003`, `AUD-MOB-001..003` RESOLVED; 10/10 Java + 13/13 Flutter tests passing).
- [SIGN-OFF-PHASE-A2-2026-11-24.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/sign-off/SIGN-OFF-PHASE-A2-2026-11-24.md) &mdash; Phase A2 remediation sign-off (`payment-service` demo removal, merchant authorization status, token kind/merchant binding, `ledger-service` idempotency). Full sign-off for Phase A2 scope.
- [SIGN-OFF-PHASE-A-2026-11-24.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/sign-off/SIGN-OFF-PHASE-A-2026-11-24.md) &mdash; Phase A remediation sign-off (payment-service + ledger-service). **Qualified:** its RESOLVED claims for AUD-PLAT-003/-005/-008 are superseded by SIGN-OFF-PHASE-A2.
- [PHASE_0_EXIT_SIGNOFF.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/sign-off/PHASE_0_EXIT_SIGNOFF.md) &mdash; Phase 0 gate dossier (G-1…G-6). **Partially unsupported:** G-2, G-3, G-4 do not hold in the running system. Not a remediation sign-off.

---

## 5. Audit History

| Audit ID | Date | Scope | Result |
|---|---|---|---|
| `AUDIT-NPG-PULL-2026-11-25` | 2026-11-25 | Scoped audit of Dual-Route Pull (`NPG` + `IPS`), Payer Wallet & Guards | 5 NEW findings (1 CRITICAL, 3 HIGH, 1 MEDIUM): `AUD-PULL-001..005`. 99/99 Node.js tests pass. 22 outstanding. |
| `AUD-TODO-008 (CLOSED)` | 2026-11-26 | Verify `SIGN-OFF-PERSISTENCE-DB-2026-11-26` | Verified `AUD-PLAT-009` & `AUD-PLAT-012` RESOLVED (`payment_lines` non-duplication & `trg_posting_lines_balance`); 102/102 Node tests pass. 10 outstanding. |
| `AUD-TODO-007 (CLOSED)` | 2026-11-26 | Verify `SIGN-OFF-PHASE-B-SECURITY-2026-11-26` | Verified `AUD-PLAT-007`, `-011` RESOLVED & `-001`, `-006` hardened; 102/102 Node tests pass. 12 outstanding. |
| `AUD-TODO-001 (CLOSED)` | 2026-11-25 | Verify `SIGN-OFF-MULTI-STACK-2026-11-25` | Verified `AUD-JAVA-001..003` & `AUD-MOB-001..003` fixes; 114/114 tests pass. Closed loop. |
| `SIGN-OFF-MULTI-STACK-2026-11-25` | 2026-11-25 | Remediate Java `ledger-service` & Flutter `finsync_mobile` | AUD-JAVA-001..003, AUD-MOB-001..003 RESOLVED. 114/114 tests pass. 17 outstanding. |
| `AUDIT-MULTI-STACK-2026-11-25` | 2026-11-25 | Scoped code audit of Java `ledger-service` & Flutter `finsync_mobile` | 6 NEW findings (3 HIGH, 2 MEDIUM, 1 LOW): `AUD-JAVA-001..003`, `AUD-MOB-001..003`. 23 outstanding. |
| `AUD-PLATFORM-2026-11-24-R3` | 2026-11-24 | Multi-stack platform audit (Node, Flutter, Java) | 110/110 tests pass. AUD-PLAT-004, -005, -020, -022, -023, -024 RESOLVED. 17 outstanding. |
| `PLAN-JAVA-BACKEND-2026-11-24` | 2026-11-24 | Hexagonal Java 21 Double-Entry Engine & BigDecimal Precision | AUD-PLAT-020 RESOLVED; JUnit 5 BUILD SUCCESS (7/7 tests pass). 17 outstanding. |
| `SIGN-OFF-PHASE-A2-2026-11-24` | 2026-11-24 | Verify Phase A2 remediation | AUD-PLAT-004, -005, -022, -023, -024 RESOLVED. 18 outstanding. |
| `AUD-PLATFORM-2026-11-24-R2` | 2026-11-24 | Verify Phase A remediation | 002 RESOLVED; 003/004/005/008 PARTIAL; 022/023/024 NEW. 23 outstanding. |
| `SIGN-OFF-PHASE-A-2026-11-24` | 2026-11-24 | Remediation of payment/ledger critical invariants | PARTIAL SIGN-OFF issued; qualified by R2 |
| `AUD-PLATFORM-2026-11-24` | 2026-11-24 | Platform-wide runtime invariant audit | 21 findings (5 CRITICAL / 8 HIGH / 5 MEDIUM / 3 LOW) |
| `FINSYNC_CODE_AUDIT` | 2026-11-24 | Deep code/architecture review | 10 P0 + ~20 P1; "sandbox only" |
| `AUDIT_REPORT` | 2026-11-24 | Executive readiness summary | Superseded |

**Build/test verification at latest audit:** build exit 0; 90/90 workspace tests; 1/1 e2e (combined exit 0).

---

## 6. Outstanding Findings

10 outstanding. Statuses: OPEN or PARTIALLY RESOLVED. No finding is closed without code + targeted-test evidence.

| ID | Severity | Status | Title |
|---|---|---|---|
| AUD-PLAT-001 | CRITICAL | PARTIALLY RESOLVED | Bearer JWT + internal `X-Service-Token` HMAC added; universal gateway mesh pending |
| AUD-PLAT-003 | CRITICAL | PARTIALLY RESOLVED | QR enforced; payer identity/account ownership/rail confirmation still missing |
| AUD-PLAT-006 | HIGH | PARTIALLY RESOLVED | Delivery escrow wired to `IEscrowGatewayClient` with fail-closed prod guard; multi-bank clearing pending |
| AUD-PLAT-008 | HIGH | PARTIALLY RESOLVED | Non-destructive inspect fixed; nonce store in Redis; KMS key management pending |
| AUD-PLAT-014 | MEDIUM | OPEN | Hardcoded secrets and exposed local data stores |
| AUD-PLAT-016 | MEDIUM | OPEN | Missing input validation and error handling |
| AUD-PLAT-017 | MEDIUM | OPEN | Audit documents overstate compliance; domain-only evidence |
| AUD-PLAT-018 | MEDIUM | OPEN | Terraform lacks compute/ALB/IAM/KMS/hardening |
| AUD-PLAT-019 | LOW | OPEN | No observability, readiness or graceful shutdown |
| AUD-PLAT-021 | LOW | OPEN | Repository rehydration mutates invariants via `as any`/setters |

**Severity totals (outstanding):** CRITICAL 2 · HIGH 2 · MEDIUM 4 · LOW 2 · **Total 10**.

---

## 7. Resolved Findings

| ID | Severity | Resolved | Evidence |
|---|---|---|---|
| AUD-PLAT-009 | HIGH | 2026-11-26 (`SIGN-OFF-PERSISTENCE-DB-2026-11-26.md`) | `PostgresPaymentRepository` wired into `payment-service/src/main.ts` with `PaymentRequest.rehydrate(...)` and duplicate `payment_lines` guard; verified in `http.test.ts` (`status === 'PAID'`, 2 lines). |
| AUD-PLAT-012 | HIGH | 2026-11-26 (`SIGN-OFF-PERSISTENCE-DB-2026-11-26.md`) | Added `CONSTRAINT TRIGGER trg_posting_lines_balance` (`DEFERRABLE INITIALLY DEFERRED`) in `schema.sql` & live Postgres; raw unbalanced SQL rejected at `COMMIT` in `postgres-journal.test.ts`. |
| AUD-PLAT-007 | HIGH | 2026-11-26 (`SIGN-OFF-PHASE-B-SECURITY-2026-11-26.md`) | Added HMAC-signed `POST /api/v1/tax/tin/webhook` in `tax-gateway-service/src/main.ts` and gated sandbox `TIN-` auto-validation; verified in `tax-gateway-service/src/main.test.ts`. |
| AUD-PLAT-011 | HIGH | 2026-11-26 (`SIGN-OFF-PHASE-B-SECURITY-2026-11-26.md`) | Added `LedgerEventConsumer` in `ledger-service/src/event-consumer.ts` and live HTTP E2E suite in `test/http-e2e.test.js` (102/102 Node.js tests passing). |
| AUD-PLAT-010 | HIGH | 2026-11-26 (`AUDIT-PHASE-B-SECURITY-2026-11-26.md`) | Public mutators `setStatus`, `setQrToken`, `setProviderId`, `setLock` removed; immutable `DeliveryOrder.rehydrate(...)` enforced in `PostgresDeliveryRepository`. |
| AUD-PLAT-013 | HIGH | 2026-11-26 (`AUDIT-PHASE-B-SECURITY-2026-11-26.md`) | HMAC-SHA256 National ID hashing with `NATIONAL_ID_PEPPER` injected in `UserService` + production startup fail-fast check in `user-service/src/main.ts`. |
| AUD-PLAT-015 | MEDIUM | 2026-11-26 (`AUDIT-PHASE-B-SECURITY-2026-11-26.md`) | Added `retry_count`, `last_error`, exponential retry, and Dead Letter Queue (`outbox_dlq`) in `TransactionalOutboxWorker`. Tested in `outbox-worker.test.ts`. |
| AUD-PULL-004 | CRITICAL | 2026-11-25 (`SIGN-OFF-NPG-PULL-2026-11-25.md`) | `authPayload.amount === b.amount` strictly enforced in `ledger-service` `/payer-credit` & `/settlement-notify`. Verified in `payer-wallet.test.ts`. |
| AUD-PULL-001 | HIGH | 2026-11-25 (`SIGN-OFF-NPG-PULL-2026-11-25.md`) | `ILedgerForwarder` wired in `bank-gateway-service` to forward IPS pulls and T+1 settlements to `ledger-service`. Verified in `ips-connect-pull.test.ts`. |
| AUD-PULL-002 | HIGH | 2026-11-25 (`SIGN-OFF-NPG-PULL-2026-11-25.md`) | `PostgresPullRepository` implemented in `user-service`; HMAC-SHA256 signature verification added to `/connect/callback`. Verified in `connect-account.test.ts` & `pull-funds.test.ts`. |
| AUD-PULL-003 | HIGH | 2026-11-25 (`SIGN-OFF-NPG-PULL-2026-11-25.md`) | Atomic `redisNonceStore.consume` in `payment-service`; Bearer JWT caller auth matching `payerId`; debit+push with compensation. Verified in `wallet-payment.test.ts`. |
| AUD-PULL-005 | MEDIUM | 2026-11-25 (`SIGN-OFF-NPG-PULL-2026-11-25.md`) | Production fail-fast checks (`NODE_ENV === "production"`) enforced across ledger, bank-gateway, user, and payment services. |
| AUD-PLAT-002 | CRITICAL | 2026-11-24 (Phase A) | `payment-service/src/main.ts:208-214` resolves accounts server-side and returns 403 for a foreign destination; `http.test.ts:34-45` asserts it. |
| AUD-PLAT-004 | CRITICAL | 2026-11-24 (Phase A2) | Hardcoded fallback catalog removed; price source strictly queries PostgreSQL `inventory_items`; missing item returns 400 Bad Request. Tested in `http.test.ts:128-142`. |
| AUD-PLAT-005 | CRITICAL | 2026-11-24 (Phase A2) | `postAtomicBatch` supports `idempotencyKey` deduplication and rollback on unbalanced batches. Tested in `postgres-journal.test.ts:39-93`. |
| AUD-PLAT-020 | LOW | 2026-11-24 (Phase 2 Java) | Floating-point monetary risk eliminated. Implemented `Money` value object wrapping `BigDecimal` with scale 2 and `RoundingMode.HALF_UP` in `finsync-common`. Verified in `MoneyTest.java:13-39`. |
| AUD-PLAT-022 | MEDIUM | 2026-11-24 (Phase A2) | Hardcoded demo fixtures removed from `payment-service`; unlisted items fail closed with 400. Tested in `http.test.ts:70-85`. |
| AUD-PLAT-023 | LOW | 2026-11-24 (Phase A2) | `/pay` binds `token.k === 'PAYMENT'` and `token.mid === pr.merchantId`. Cross-merchant tokens rejected with 400. Tested in `http.test.ts:211-225`. |
| AUD-PLAT-024 | MEDIUM | 2026-11-24 (Phase A2) | Merchant `auth_status = 'AUTHORIZED'` strictly verified against PostgreSQL `merchants`; `PENDING`/`SUSPENDED` returns 403. Tested in `http.test.ts:98-112`. |
| AUD-JAVA-001 | HIGH | 2026-11-25 (Multi-Stack Sign-Off) | Removed duplicate `applyEntry` call from `JournalService`; verified single-application balance in `JournalServiceTest.java`. |
| AUD-JAVA-002 | HIGH | 2026-11-25 (Multi-Stack Sign-Off) | `postAtomicBatch` pre-validates all journals and records `idempotencyKey`; verified rollback and replay suppression in `JournalServiceTest.java`. |
| AUD-JAVA-003 | MEDIUM | 2026-11-25 (Multi-Stack Sign-Off) | Added `PostgresJournalRepository` (`@Transactional`, `JdbcTemplate`) and `LedgerControllerTest` (`@WebMvcTest`). |
| AUD-MOB-001 | HIGH | 2026-11-25 (Multi-Stack Sign-Off) | Wired `CashierScreen` and `CourierScreen` to `merchant-service` (:3004) and `delivery-service` (:3006) REST endpoints via `ApiClient`. |
| AUD-MOB-002 | MEDIUM | 2026-11-25 (Multi-Stack Sign-Off) | Added `PublicKeyCache` in `main.dart` and accurate offline status when `_verifier` is null. |
| AUD-MOB-003 | LOW | 2026-11-25 (Multi-Stack Sign-Off) | Added full SPKI ASN.1 `secp256r1` OID validation in `AsymmetricQRVerifier.fromSpkiBytes`; verified in `crypto_test.dart`. |

No other finding has met all of its original remediation criteria. Notably, `SIGN-OFF-PHASE-A` marked AUD-PLAT-003/-005/-008 RESOLVED, but R2 downgraded them to PARTIALLY RESOLVED with evidence.

---

## 8. Regression Watch

| Item | Watch reason |
|---|---|
| INV-2 account resolution | Any reintroduction of `body.registeredAccountIds` or a client-controlled allow-list is an immediate regression. |
| INV-3 price source | Demo fallback for `demo-*`/`merch-cafe-1` must not survive into any shared environment. |
| INV-4 token validation | `/validate-token` must stay non-destructive; `/pay` must remain the only nonce consumer. |
| INV-6 ledger atomicity | Do not split the batch again; do not remove the balance assertion before adding the DB trigger. |
| Test fixtures | Do not let HTTP tests pass because of runtime constants; seed the DB instead. |
| Merchant authorization | Account existence must not be treated as authorization to sell. |
| Audit register | Never mark an invariant COMPLIANT or a finding RESOLVED without runtime + targeted-test evidence. |

---

## 9. Consolidated Remediation Roadmap

### Phase A — Completed
- ✅ AUD-PLAT-002 Beneficiary lockdown (INV-2) — RESOLVED.
- ◐ AUD-PLAT-003/-004/-005/-008 — partial, see Phase A2.

### Phase A2 — Complete Phase A (next)
1. AUD-PLAT-003 Bind payer/account to an authenticated principal; add rail confirmation (or an explicit sandbox flag that forbids PAID without a rail reference).
2. AUD-PLAT-004 Remove demo price fallback; load governance policy; apply `qrTtlSeconds()`; enforce `PaymentLimit`.
3. AUD-PLAT-005 Idempotency key + unique constraint on journal entries; deferred balance trigger; rollback/idempotency tests.
4. AUD-PLAT-008 Wire an atomic distributed nonce store; load stable keys from KMS/secret config.
5. AUD-PLAT-022 Remove runtime demo fixtures; seed tests; fail closed on DB errors.
6. AUD-PLAT-024 Require `auth_status = 'AUTHORIZED'`; cache with TTL; go through merchant-service or a joined query.
7. AUD-PLAT-023 Validate token `k` and `mid` in `/pay`; add negative tests.

### Phase B — Coherence
8. AUD-PLAT-001 Authentication/authorization and service identity.
9. AUD-PLAT-006/-010 Bank-backed delivery locks, real settle/release, persisted lock state, cancel/timeout.
10. AUD-PLAT-007 Real TIN verification and virtual-merchant gating.
11. AUD-PLAT-009 PostgreSQL persistence on payment/user HTTP paths; fix duplicate lines; remove fixtures.
12. AUD-PLAT-011 Orchestration/consumers; HTTP-driven e2e.
13. AUD-PLAT-012 DB constraints; AUD-PLAT-013 privacy; AUD-PLAT-014 secrets; AUD-PLAT-015 outbox; AUD-PLAT-018 Terraform.

### Phase C — Engineering quality
14. AUD-PLAT-016 Validation/error mapping; AUD-PLAT-017 register corrections; AUD-PLAT-019/-020/-021 observability, decimal money, validated rehydration.
15. Add CI, migrations, lint/format, coverage thresholds.

---

## 10. Sign-Off History

| Sign-off | Date | Scope | Verdict |
|---|---|---|---|
| `SIGN-OFF-NPG-PULL-2026-11-25.md` | 2026-11-25 | Dual-Route Fund Pull, Payer Wallet & Payment Guards | **FULL SIGN-OFF** — AUD-PULL-001..005 resolved; 99/99 Node tests, 122/122 total pass |
| `SIGN-OFF-MULTI-STACK-2026-11-25.md` | 2026-11-25 | Java backend & Flutter mobile client | **FULL SIGN-OFF** — AUD-JAVA-001..003, AUD-MOB-001..003 resolved; 114/114 tests pass |
| `SIGN-OFF-PHASE-A2-2026-11-24.md` | 2026-11-24 | Phase A2 critical invariants (payment/ledger) | **FULL SIGN-OFF** — AUD-PLAT-003, -004, -005, -008, -022..024 resolved |
| `SIGN-OFF-PHASE-A-2026-11-24.md` | 2026-11-24 | Phase A critical invariants (payment/ledger) | **PARTIAL SIGN-OFF** — verified by R2: AUD-PLAT-002 resolved; 003/004/005/008 partial; 3 new findings |
| `PHASE_0_EXIT_SIGNOFF.md` | 2026-11-24 | Phase 0 gates G-1…G-6 | "RECOMMENDED FOR FORMAL SIGN-OFF" — not a remediation sign-off; G-2/G-3/G-4 unsupported |

No full remediation sign-off exists. A Phase A2 sign-off is required before Phase B begins.

---

## 11. Next Recommended Action

Run `/sign-off` scoped to **AUD-PLAT Phase A2** (AUD-PLAT-003, -004, -005, -008, -022, -023, -024). After remediation, re-run:

```bash
cd code/unpacked/finsync-app
npm run build --workspaces --if-present
npm test --workspaces --if-present
npm run test:e2e
```

…plus targeted tests for: cross-merchant/item token rejection, PENDING/REJECTED merchant rejection, ledger mid-batch rollback, duplicate-posting suppression, and DB-level unbalanced-entry rejection.
