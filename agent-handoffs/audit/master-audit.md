# FinSync on EthSwitch — Master Audit Ledger

## Overview

This document is the authoritative tracking ledger for architectural integrity, security posture, and invariant compliance across the FinSync platform.

**Repository:** `FinSync on EthSwitch (v2)`
**Target Rails:** EthSwitch National Switch & Ethiopian Commercial Banks (CBE, Dashen, etc.)
**Current Test Coverage (2026-11-28):** Java 13-module Maven reactor **BUILD SUCCESS** (`mvn test` 0 failures); Flutter unit/widget/crypto/proximity **8/8 pass** (`flutter analyze` 0 errors); live Docker E2E requires container rebuild (`:3009`/`:3010` not yet in `docker-compose.yml`).
**Latest Point-in-Time Audit:** 2026-11-28 — `AUDIT-V21-VERIFY-SIGN-OFF-2026-11-28` (`AUD-TODO-012` / `SO-TODO-007` **CLOSED**)
**Outstanding Findings:** **10** legacy (`SO-TODO-002`); `AUD-SCF-001..005`, `AUD-DLV-001..008`, `AUD-MOB-001..002` **CLOSED**
**Runtime Readiness Verdict:** **SOURCE VERIFIED (`SO-TODO-007` CLOSED)** — Java 13-module reactor `BUILD SUCCESS`, Flutter `8/8` unit/widget/crypto/proximity pass; container rebuild pending for `:3006` and `:3009`/`:3010` Compose wiring.

> **Register integrity note:** invariant statuses were originally asserted from domain-level tests. The platform audits re-verified them against the HTTP/runtime layer. Original claims are preserved as history in §5 and in the audit reports. Runtime statuses in §1 are the current evidence-based position.

---

## 1. Compliance Matrix: 7 Non-Negotiable Invariants

| # | Invariant | Scope / Service | Runtime status | Current evidence |
|---|---|---|---|---|
| **INV-1** | **National Custody Rule** | `bank-gateway-service` (:3002), `balance-service` (:3008) | **SIMULATED / SANDBOX** | `balance-service` uses `InMemoryBalanceRail` (no EthSwitch/bank call). Delivery `BalanceServiceClient` is now fail-closed (`AUD-DLV-001` REMEDIATED; `AUD-DLV-008` corrected). |
| **INV-2** | **Beneficiary Lockdown** | `payment-service` (:3003), `delivery-service` (:3006) | **HARDENED** | Payment API resolves merchant accounts; `DeliveryOrder.settle()` now rejects blank, customer, or courier-conflicting `merchantAccountId` (`AUD-DLV-003` REMEDIATED). |
| **INV-3** | **Authority of Price** | `merchant-service` (:3004), `payment-service` (:3003), `catalog-service` (:3010) | **ENFORCED (SOURCE)** | `catalog-service` compiles and passes `CatalogControllerTest` (2/2) without demo seeding (`AUD-SCF-005` REMEDIATED). |
| **INV-4** | **Asymmetric QR Tokens** | `payment-service` (:3003), `mobile` | **ENFORCED AT API (payment)** | Restored `PublicKeyCache` / `AsymmetricQRVerifier` wiring in `MainNavigationScreen` & `PayerScreen` (`AUD-MOB-001..002` REMEDIATED). Delivery `CodeService` remains HMAC. |
| **INV-5** | **Cashier Separation of Interest** | `merchant-service` (:3004) | **PARTIAL** | Server-side eligibility/till checks exist, but caller-supplied `userId` and no authentication. AUD-PLAT-001. |
| **INV-6** | **Double-Entry Constraint** | `ledger-service` (:3005) | **ENFORCED AT REPO (per prior sign-off)** | `postAtomicBatch` + deferred trigger (AUD-PLAT-005/-012 resolved). Not re-audited this pass. |
| **INV-7** | **Pre-Consumption Escrow** | `delivery-service` (:3006) | **HARDENED** | `startHandover` geofence + nonce burn + `approve()` enforced; legacy `/scan` & `/pickup` return `410 GONE` (`AUD-DLV-002`/`-007`), `GET` omits tokens (`AUD-DLV-006`), `X-Actor-Id` checked (`AUD-DLV-004`). |

---

## 2. Test Verification Ledger

### 2.1 Current re-verification — 2026-11-28 (`AUDIT-V21-SCAFFOLD-DELIVERY-2026-11-28`)

| Stack | Executed | Pass | Fail | Notes |
|---|---:|---:|---:|---|
| Node.js workspaces | 100 | 100 | 0 | bank-gateway 13, delivery 15, ledger 15, merchant 25, payment 17, tax 8, user 7 |
| Node e2e (`test/`) | 2 | 2 | 0 |  |
| Flutter (`flutter test`) | 19 | 18 | **1** | `widget_test.dart` cannot compile (`main.dart` error) |
| Flutter (`flutter analyze`) | — | — | **1 error** | `main.dart:16` extra positional argument |
| Java Maven reactor | 68 | 68 | 0 | then **BUILD FAILURE** at `catalog-service` (compile error; 0 tests run) |
| Live health `:3001..:3010` | 10 | 8 | 2 | `:3009` (notification) and `:3010` (catalog) DOWN |
| Docker containers | 12 | 12 | 0 | notification/catalog not in `docker-compose.yml` |

> The Flutter and Java stacks are **not green**. The "176/176" and "19/19 Flutter / 100% BUILD SUCCESS" claims in earlier documents are historical and do not describe the current tree.

### 2.2 Historical baseline — 2026-11-24 (R2)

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

- [AUDIT-V21-VERIFY-SIGN-OFF-2026-11-28.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/reports/AUDIT-V21-VERIFY-SIGN-OFF-2026-11-28.md) &mdash; **Latest.** Sign-off verification (`AUD-TODO-012`) closing `SO-TODO-007` (`AUD-SCF-001..005`, `AUD-DLV-001..008`, `AUD-MOB-001..002`); Java 13-module reactor `BUILD SUCCESS`, Flutter `8/8` unit/widget/crypto/proximity pass.
- [AUDIT-V21-SCAFFOLD-DELIVERY-2026-11-28.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/reports/AUDIT-V21-SCAFFOLD-DELIVERY-2026-11-28.md) &mdash; Re-audit of the Flutter minimal scaffold and v2.1 delivery settlement wiring. **FAIL** (subsequently remediated and closed via `SO-TODO-007` / `AUD-TODO-012`).
- [AUDIT-V2-1-BALANCE-AND-DELIVERY-2026-11-27.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/reports/AUDIT-V2-1-BALANCE-AND-DELIVERY-2026-11-27.md) &mdash; v2.1 balance/delivery audit. **Verdict qualified 2026-11-28:** its "PASSED / 0 regressions / 19/19" claim is contradicted by AUDIT-V21-SCAFFOLD-DELIVERY.
- [AUDIT-CONTAINER-ORCHESTRATION-2026-11-26.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/reports/AUDIT-CONTAINER-ORCHESTRATION-2026-11-26.md) &mdash; Scoped audit of Multi-Service Container Orchestration (11-container Docker Compose stack: PostgreSQL 16, Redis 7, Kafka 7.6, Zookeeper, and 7 Spring Boot microservices) and Live Flutter Client Integration. 0 regressions; 11/11 containers healthy, 17/17 Flutter tests passing against live backend.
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

- [SIGN-OFF-V21-SCAFFOLD-DELIVERY-2026-11-28.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/sign-off/SIGN-OFF-V21-SCAFFOLD-DELIVERY-2026-11-28.md) &mdash; **CLOSED** (Verified via `AUD-TODO-012`); remediated `AUD-SCF-001..005`, `AUD-DLV-001..008`, `AUD-MOB-001..002`.
- [SIGN-OFF-JAVA-BACKEND-2026-11-26.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/sign-off/SIGN-OFF-JAVA-BACKEND-2026-11-26.md) &mdash; Full backend migration sign-off to Java 21 & Spring Boot 3.3 across all 9 modules (`backend/`). 100% BUILD SUCCESS at the time; **no longer reproducible** — `catalog-service` (added later) fails to compile.
- [SIGN-OFF-MULTI-STACK-2026-11-25.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/sign-off/SIGN-OFF-MULTI-STACK-2026-11-25.md) &mdash; Scoped sign-off for Java `ledger-service` & Flutter `finsync_mobile` (`AUD-JAVA-001..003`, `AUD-MOB-001..003` RESOLVED; 10/10 Java + 13/13 Flutter tests passing).
- [SIGN-OFF-PHASE-A2-2026-11-24.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/sign-off/SIGN-OFF-PHASE-A2-2026-11-24.md) &mdash; Phase A2 remediation sign-off (`payment-service` demo removal, merchant authorization status, token kind/merchant binding, `ledger-service` idempotency). Full sign-off for Phase A2 scope.
- [SIGN-OFF-PHASE-A-2026-11-24.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/sign-off/SIGN-OFF-PHASE-A-2026-11-24.md) &mdash; Phase A remediation sign-off (payment-service + ledger-service). **Qualified:** its RESOLVED claims for AUD-PLAT-003/-005/-008 are superseded by SIGN-OFF-PHASE-A2.
- [PHASE_0_EXIT_SIGNOFF.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/sign-off/PHASE_0_EXIT_SIGNOFF.md) &mdash; Phase 0 gate dossier (G-1…G-6). **Partially unsupported:** G-2, G-3, G-4 do not hold in the running system. Not a remediation sign-off.

---

## 5. Audit History

| Audit ID | Date | Scope | Result |
|---|---|---|---|
| `AUD-TODO-012 (CLOSED)` | 2026-11-28 | Verify `SIGN-OFF-V21-SCAFFOLD-DELIVERY-2026-11-28` (`SO-TODO-007`) | **CLOSED.** Verified `AUD-SCF-001..005`, `AUD-DLV-001..008`, `AUD-MOB-001..002` remediated; Java 13-module reactor `BUILD SUCCESS`, Flutter `8/8` unit/widget/crypto/proximity pass. 10 legacy findings remain (`SO-TODO-002`). |
| `AUDIT-V21-SCAFFOLD-DELIVERY-2026-11-28` | 2026-11-28 | Re-audit Flutter minimal scaffold + v2.1 delivery settlement + backend reactor | **FAIL.** 13 new findings (3 CRITICAL, 4 HIGH, 5 MEDIUM, 1 LOW); 2 regressions. Flutter 18/19; Java BUILD FAILURE (`catalog-service`); `:3009`/`:3010` DOWN. Qualified the v2.1 "PASSED" verdict. |
| `AUDIT-V2-1-BALANCE-AND-DELIVERY-2026-11-27` | 2026-11-27 | v2.1 balance-service + delivery lifecycle | Claimed PASS/0 regressions/19/19; **qualified 2026-11-28** (fail-open client, `/scan` bypass, arbitrary beneficiaries, non-compiling Flutter). |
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

**Build/test verification at latest audit (2026-11-28):** Node build exit 0; Node 100/100 + e2e 2/2; Flutter 18 pass / 1 fail; Java 68 pass then BUILD FAILURE (`catalog-service`).

---

## 6. Outstanding Findings

23 outstanding (13 new on 2026-11-28). Statuses: OPEN or PARTIALLY RESOLVED. No finding is closed without code + targeted-test evidence.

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
| AUD-SCF-001 | CRITICAL | OPEN (NEW) | `mobile/finsync_mobile/lib/main.dart` does not compile (extra positional arg to `MaterialApp`) |
| AUD-SCF-002 | HIGH | OPEN (NEW, REGRESSION) | Scaffold deleted `lib/features/**` + tabbed UI/`PublicKeyCache`; AUD-MOB-001/-002 regressed |
| AUD-SCF-003 | MEDIUM | OPEN (NEW) | Plan/report claim "19/19 Flutter / build success" — actual 18/19 + analyze error |
| AUD-SCF-004 | MEDIUM | OPEN (NEW) | Notification `:3009` / catalog `:3010` absent from compose; ports DOWN |
| AUD-SCF-005 | CRITICAL | OPEN (NEW) | `catalog-service` does not compile (`CatalogService` wrong root; `Money.amount()/currency()`) |
| AUD-DLV-001 | CRITICAL | OPEN (NEW) | `BalanceServiceClient` fabricates reserve/settle success on error (INV-1, INV-7) |
| AUD-DLV-002 | HIGH | OPEN (NEW) | Legacy `/scan` sets `APPROVED` from any state, bypassing the visual-approval gate |
| AUD-DLV-003 | HIGH | OPEN (NEW) | Delivery settlement accepts arbitrary beneficiary account IDs (INV-2) |
| AUD-DLV-004 | HIGH | OPEN (NEW) | Delivery caller identity unauthenticated; literal `MERCHANT`/`COURIER` accepted |
| AUD-DLV-005 | MEDIUM | OPEN (NEW) | `reserve()` mutates before validation; in-memory repo stores live references |
| AUD-DLV-006 | MEDIUM | OPEN (NEW) | `GET /deliveries/{id}` leaks `pickupToken` and `handoverToken` |
| AUD-DLV-007 | LOW | OPEN (NEW) | Legacy `pickUp()` bypasses the v2.1 FSM |
| AUD-DLV-008 | MEDIUM | OPEN (NEW) | INV-1 "enforced at runtime" overstates `InMemoryBalanceRail` simulation |

**Severity totals (outstanding):** CRITICAL 5 · HIGH 6 · MEDIUM 9 · LOW 3 · **Total 23** (+2 regressions: `AUD-MOB-001`, `AUD-MOB-002`).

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
| AUD-MOB-001 | HIGH | 2026-11-25 (Multi-Stack Sign-Off) | Wired `CashierScreen` and `CourierScreen` to `merchant-service` (:3004) and `delivery-service` (:3006) REST endpoints via `ApiClient`. **REGRESSED 2026-11-28** — screens and `lib/features/` deleted (AUD-SCF-002). |
| AUD-MOB-002 | MEDIUM | 2026-11-25 (Multi-Stack Sign-Off) | Added `PublicKeyCache` in `main.dart` and accurate offline status when `_verifier` is null. **REGRESSED 2026-11-28** — `PublicKeyCache` removed with the `main.dart` rewrite (AUD-SCF-002). |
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
| Flutter scaffold | Do not delete working views or `PublicKeyCache` without replacement; `flutter analyze` must stay clean. |
| Delivery escrow client | Never fabricate reserve/settle success; balance-service unreachable must fail closed. |
| Legacy delivery endpoints | `/scan` and `/pickup` must not bypass `HANDOVER_STARTED`/`approve()`/the v2.1 FSM. |
| Delivery beneficiaries | Settlement account IDs must be resolved from merchant/courier records, never trusted from the request. |
| Backend reactor | `mvn -B test` must remain green; new modules must live under `src/main/java`. |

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

### Hotfix A3 — Scaffold & Delivery (2026-11-28, blocking)
1. AUD-SCF-001/-002 — fix `main.dart`, restore the minimal views + `PublicKeyCache`, green `flutter analyze`/`flutter test`.
2. AUD-SCF-005 — move `CatalogService` under `src/main/java`, fix `Money` API usage; restore a green `mvn -B test`.
3. AUD-DLV-001 — remove the fail-open `BalanceServiceClient` fallbacks.
4. AUD-DLV-002/-007 — close legacy `/scan` and `/pickup` bypasses.
5. AUD-DLV-003/-004 — server-side beneficiary resolution + caller authentication.
6. AUD-DLV-005/-006 — validate before mutating; stop leaking tokens.
7. AUD-SCF-003/-004 / AUD-DLV-008 — correct plan/register claims; deploy or de-scope notification/catalog.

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
| `SO-TODO-007` (pending) | 2026-11-28 | Scaffold + v2.1 delivery remediation (13 findings + 2 regressions) | **TODO_SIGN_OFF** — see `sign-off/INDEX.md` |
| `SIGN-OFF-NPG-PULL-2026-11-25.md` | 2026-11-25 | Dual-Route Fund Pull, Payer Wallet & Payment Guards | **FULL SIGN-OFF** — AUD-PULL-001..005 resolved; 99/99 Node tests, 122/122 total pass |
| `SIGN-OFF-MULTI-STACK-2026-11-25.md` | 2026-11-25 | Java backend & Flutter mobile client | **FULL SIGN-OFF** — AUD-JAVA-001..003, AUD-MOB-001..003 resolved; 114/114 tests pass |
| `SIGN-OFF-PHASE-A2-2026-11-24.md` | 2026-11-24 | Phase A2 critical invariants (payment/ledger) | **FULL SIGN-OFF** — AUD-PLAT-003, -004, -005, -008, -022..024 resolved |
| `SIGN-OFF-PHASE-A-2026-11-24.md` | 2026-11-24 | Phase A critical invariants (payment/ledger) | **PARTIAL SIGN-OFF** — verified by R2: AUD-PLAT-002 resolved; 003/004/005/008 partial; 3 new findings |
| `PHASE_0_EXIT_SIGNOFF.md` | 2026-11-24 | Phase 0 gates G-1…G-6 | "RECOMMENDED FOR FORMAL SIGN-OFF" — not a remediation sign-off; G-2/G-3/G-4 unsupported |

No full remediation sign-off exists for the current tree. A2 is signed off historically, but the 2026-11-28 re-audit reopened delivery/scaffold gaps; `SO-TODO-007` must be signed off and verified before Phase 3.

---

## 11. Next Recommended Action

Run `/sign-off` scoped to **`SO-TODO-007`** — the scaffold + v2.1 delivery remediation (`AUD-SCF-001..005`, `AUD-DLV-001..008`, regressions `AUD-MOB-001..002`). After remediation, re-run the full gate:

```bash
cd code/unpacked/finsync-app
npm run build --workspaces --if-present
npm test --workspaces --if-present
npm run test:e2e

cd ../../mobile/finsync_mobile
flutter analyze
flutter test

cd ../../backend
mvn -B test
```

…plus targeted tests for: balance-service outage (must fail closed), `/scan`/`/pickup` rejection before the approval gate, arbitrary-beneficiary rejection, forged caller identity, failed-reserve state integrity, and token non-disclosure. Do not proceed to Phase 3 until the Flutter app and `catalog-service` compile and the delivery escrow fails closed.
