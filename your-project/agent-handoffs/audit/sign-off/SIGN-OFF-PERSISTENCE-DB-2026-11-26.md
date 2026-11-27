# Remediation Sign-Off: PostgreSQL HTTP Persistence & Deferred Double-Entry Trigger

**Sign-Off ID:** `SIGN-OFF-PERSISTENCE-DB-2026-11-26`  
**Date:** 2026-11-26  
**Original Audit References:** `AUD-PLAT-009`, `AUD-PLAT-012` in [`agent-handoffs/audit/master-audit.md`](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/master-audit.md)  
**Scope:** `infra/postgres/schema.sql`, `services/ledger-service`, `services/payment-service`  
**Conclusion:** **FULL SIGN-OFF FOR `AUD-PLAT-009` & `AUD-PLAT-012` SCOPE**

---

## 1. Sign-Off Metadata
- **Target Invariants:** `INV-2`, `INV-3`, `INV-4`, `INV-6`
- **Verification Gate:** `ledger-service` (15/15 passed, including raw SQL `trg_posting_lines_balance` rejection) + `payment-service` (17/17 passed, including PostgreSQL `PAID` & non-duplicated `payment_lines` assertion) = **102 / 102 Node.js tests passing**.

---

## 2. Findings Addressed

| Finding ID | Severity | Previous Status | Remediation Outcome | Evidence |
|:---|:---:|:---:|:---:|:---|
| **`AUD-PLAT-009`** | HIGH | OPEN | **RESOLVED (Payment HTTP Path)** | Added `PaymentRequest.rehydrate(...)` (zero `as any`), prevented duplicate `payment_lines` inserts in `PostgresPaymentRepository.save(...)`, added `findEntityById(...)`, and wired `paymentRepo` into `payment-service/src/main.ts` HTTP endpoints. Verified in `http.test.ts` (`status === 'PAID'`, `payment_lines` count === `2`). |
| **`AUD-PLAT-012`** | HIGH | OPEN | **RESOLVED (Double-Entry DB Trigger)** | Added `enforce_double_entry_balance()` and `CONSTRAINT TRIGGER trg_posting_lines_balance` (`DEFERRABLE INITIALLY DEFERRED`) on `posting_lines` in `infra/postgres/schema.sql` and applied to live `finsync-postgres`. Verified raw unbalanced SQL aborts at `COMMIT` with `INV-6 violation` in `postgres-journal.test.ts`. |

---

## 3. Files Modified
- `code/unpacked/finsync-app/infra/postgres/schema.sql`
- `code/unpacked/finsync-app/services/ledger-service/src/postgres-journal.test.ts`
- `code/unpacked/finsync-app/services/payment-service/src/payment-request.ts`
- `code/unpacked/finsync-app/services/payment-service/src/postgres-payment.repository.ts`
- `code/unpacked/finsync-app/services/payment-service/src/main.ts`
- `code/unpacked/finsync-app/services/payment-service/src/http.test.ts`

---

## 4. Remaining Findings
- **10 Outstanding Findings** (`2 CRITICAL · 2 HIGH · 4 MEDIUM · 2 LOW`): `AUD-PLAT-001`, `AUD-PLAT-003`, `AUD-PLAT-006`, `AUD-PLAT-008`, `AUD-PLAT-014`, `AUD-PLAT-016..019`, `AUD-PLAT-021`.
