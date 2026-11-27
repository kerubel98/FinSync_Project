# Audit Sign-Off Directory

This directory stores formal remediation sign-off dossiers, phase exit evaluations, and the active **Sign-Off TODO Queue** for the FinSync on EthSwitch platform.

---

## Sign-Off TODO Queue (Closed-Loop Handoff)

- **`/audit`** writes `TODO_SIGN_OFF` rows here whenever new or unresolved findings require remediation, linking the originating audit report.
- **`/sign-off`** implements fixes for all `TODO_SIGN_OFF` rows (even if no code changed since the last audit), marks them `SIGNED_OFF`, and writes a `TODO_VERIFY_SIGN_OFF` row back to [`agent-handoffs/audit/reports/INDEX.md`](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/reports/INDEX.md) recommending `/audit` to verify and close them.
- **`/audit`** marks verified items `CLOSED` once confirmed.

| Sign-Off TODO ID | Findings | Remediation Direction | Audit Report Reference | Status |
|:---|:---|:---|:---|:---:|
| `SO-TODO-001` | `AUD-JAVA-001..003`, `AUD-MOB-001..003` | Fix Java `JournalService` double-posting & batch idempotency, add `PostgresJournalRepository` + controller tests, wire Flutter `CashierScreen`/`CourierScreen`, add `PublicKeyCache` & SPKI ASN.1 validation. | [AUDIT-MULTI-STACK-2026-11-25.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/reports/AUDIT-MULTI-STACK-2026-11-25.md) | **CLOSED** (Verified via `AUD-TODO-001`) |
| `SO-TODO-002` | `AUD-PLAT-001`, `AUD-PLAT-003`, `AUD-PLAT-006..019`, `AUD-PLAT-021` | Phase B/C remediation: OAuth2/JWT caller auth, bank-backed delivery escrow locks, real TIN verification, pure PostgreSQL HTTP persistence, Kafka orchestration, DB triggers. | [AUDIT-PLATFORM-2026-11-24-R3.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/reports/AUDIT-PLATFORM-2026-11-24-R3.md) | **TODO_SIGN_OFF** |
| `SO-TODO-003` | `AUD-PULL-001..005` | Bind `ethswitchAuthorityJWT.amount` in `ledger-service` `/payer-credit`, wire `bank-gateway-service` webhooks to `ledger-service`, add HMAC sig on `/connect/callback` + PostgreSQL persistence, move `walletPaymentNonces` to Redis + Bearer auth, and enforce production secret checks. | [AUDIT-NPG-PULL-2026-11-25.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/reports/AUDIT-NPG-PULL-2026-11-25.md) | **CLOSED** (Verified via `AUD-TODO-002`) |
| `SO-TODO-004` | `AUD-PLAT-001`, `AUD-PLAT-006`, `AUD-PLAT-007`, `AUD-PLAT-011` | Remediate remaining Phase B items: universal API gateway authentication, multi-bank delivery escrow settlement, Ministry of Revenues TIN webhook, and Kafka event consumer loop. | [AUDIT-PHASE-B-SECURITY-2026-11-26.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/reports/AUDIT-PHASE-B-SECURITY-2026-11-26.md) | **CLOSED** (Verified via `AUD-TODO-007`) |
| `SO-TODO-005` | `AUD-JAVA-FULL-001` | Formal verification sign-off dossier for full backend migration to Java 21 & Spring Boot 3.3 across all 9 modules (`backend/`), container orchestration wiring, and production database profile configuration. | [AUDIT-JAVA-BACKEND-FULL-MIGRATION-2026-11-26.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/reports/AUDIT-JAVA-BACKEND-FULL-MIGRATION-2026-11-26.md) | **CLOSED** (Verified via `AUD-TODO-005`) |
| `SO-TODO-006` | `AUD-PLAT-009`, `AUD-PLAT-012` | Wire `PostgresPaymentRepository` into `payment-service` HTTP paths (preventing duplicated `payment_lines`) and add PostgreSQL deferred `INV-6` double-entry trigger `trg_posting_lines_balance`. | [master-audit.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/master-audit.md) | **CLOSED** (Verified via `AUD-TODO-008`) |

---

## Available Sign-Offs
- **[SIGN-OFF-PERSISTENCE-DB-2026-11-26.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/sign-off/SIGN-OFF-PERSISTENCE-DB-2026-11-26.md)**: **Latest.** PostgreSQL HTTP persistence in `payment-service` (`AUD-PLAT-009`) & deferred `INV-6` balance trigger `trg_posting_lines_balance` (`AUD-PLAT-012`). 102/102 Node.js tests passing.
- **[SIGN-OFF-PHASE-B-SECURITY-2026-11-26.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/sign-off/SIGN-OFF-PHASE-B-SECURITY-2026-11-26.md)**: Phase B2 remediation sign-off (`AUD-PLAT-007` MoR TIN HMAC webhook & `AUD-PLAT-011` Kafka consumer + HTTP E2E RESOLVED; `AUD-PLAT-001` & `AUD-PLAT-006` hardened; 102/102 Node.js tests passing).
- **[SIGN-OFF-JAVA-BACKEND-2026-11-26.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/sign-off/SIGN-OFF-JAVA-BACKEND-2026-11-26.md)**: **Latest.** Full backend migration to Java 21 & Spring Boot 3.3 across all 9 modules (`backend/`). 100% BUILD SUCCESS, 48/48 Java tests passing, 160/160 platform tests passing with zero failures.
- **[SIGN-OFF-NPG-PULL-2026-11-25.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/sign-off/SIGN-OFF-NPG-PULL-2026-11-25.md)**: Scoped remediation sign-off for Dual-Route Fund Pull, Payer Wallet Ledger, and Wallet Payment Guards (`AUD-PULL-001..005` RESOLVED; 99/99 Node tests, 122/122 platform tests passing).
- **[SIGN-OFF-MULTI-STACK-2026-11-25.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/sign-off/SIGN-OFF-MULTI-STACK-2026-11-25.md)**: Scoped sign-off for Java `ledger-service` & Flutter `finsync_mobile` (`AUD-JAVA-001..003`, `AUD-MOB-001..003` RESOLVED; 114/114 tests passing).
- **[SIGN-OFF-PHASE-A2-2026-11-24.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/sign-off/SIGN-OFF-PHASE-A2-2026-11-24.md)**: Phase A2 remediation sign-off (`payment-service` demo removal, merchant `auth_status = 'AUTHORIZED'`, token kind/merchant binding, `ledger-service` idempotency).
- **[SIGN-OFF-PHASE-A-2026-11-24.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/sign-off/SIGN-OFF-PHASE-A-2026-11-24.md)**: Phase A critical invariants sign-off (`payment-service` & `ledger-service`).
- **[PHASE_0_EXIT_SIGNOFF.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/sign-off/PHASE_0_EXIT_SIGNOFF.md)**: Formal Phase 0 Exit Sign-Off Dossier detailing gating criteria G-1 through G-6 evaluations.
