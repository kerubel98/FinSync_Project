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

---

## Available Sign-Offs
- **[SIGN-OFF-MULTI-STACK-2026-11-25.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/sign-off/SIGN-OFF-MULTI-STACK-2026-11-25.md)**: **Latest.** Scoped sign-off for Java `ledger-service` & Flutter `finsync_mobile` (`AUD-JAVA-001..003`, `AUD-MOB-001..003` RESOLVED; 114/114 tests passing).
- **[SIGN-OFF-PHASE-A2-2026-11-24.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/sign-off/SIGN-OFF-PHASE-A2-2026-11-24.md)**: Phase A2 remediation sign-off (`payment-service` demo removal, merchant `auth_status = 'AUTHORIZED'`, token kind/merchant binding, `ledger-service` idempotency).
- **[SIGN-OFF-PHASE-A-2026-11-24.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/sign-off/SIGN-OFF-PHASE-A-2026-11-24.md)**: Phase A critical invariants sign-off (`payment-service` & `ledger-service`).
- **[PHASE_0_EXIT_SIGNOFF.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/sign-off/PHASE_0_EXIT_SIGNOFF.md)**: Formal Phase 0 Exit Sign-Off Dossier detailing gating criteria G-1 through G-6 evaluations.
