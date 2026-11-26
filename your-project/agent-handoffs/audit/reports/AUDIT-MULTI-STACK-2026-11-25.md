# Scoped Code Audit Report: Java 21 Backend Core & Flutter Mobile Client

**Report ID:** `AUDIT-MULTI-STACK-2026-11-25`  
**Audit Date:** 2026-11-25  
**Scope:** `backend/` (Java 21 / Spring Boot 3.3 `finsync-common` + `ledger-service`) and `mobile/finsync_mobile/` (Flutter 3.44 / Dart 3.12)  
**Governing Standard:** FinSync 7 Non-Negotiable Invariants & `.agents/skills/code-audit/SKILL.md`  
**Remediation Sign-Off:** [`SIGN-OFF-MULTI-STACK-2026-11-25.md`](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/sign-off/SIGN-OFF-MULTI-STACK-2026-11-25.md) (**FULL SIGN-OFF — All 6 findings RESOLVED**)

---

## 1. Audit Metadata and Scope

- **Trigger:** `/code-audit`
- **Target Subsystems:**
  - `backend/finsync-common/` (`Money`, exceptions)
  - `backend/ledger-service/` (`Journal`, `JournalEntry`, `PostingLine`, `JournalService`, `InMemoryJournalRepository`, `LedgerController`)
  - `mobile/finsync_mobile/lib/` (`AsymmetricQRVerifier`, `TokenPayload`, `ApiClient`, `PayerScreen`, `CashierScreen`, `CourierScreen`, `main.dart`)
- **Application Code Modified During Audit:** None (read-only audit per skill rules).

---

## 2. Executive Summary

A deep line-by-line code audit of the newly scaffolded **Java 21 Backend Core (`backend/`)** and **Flutter Mobile Client (`mobile/finsync_mobile/`)** confirmed strong domain modeling (`Money` BigDecimal value object, `JournalEntry` double-entry balance guard, offline NIST P-256 ECDSA verification), while uncovering **6 concrete defects** (3 HIGH, 2 MEDIUM, 1 LOW) that must be remediated before these new stacks replace the existing Node.js/TS runtime.

Most critically, `backend/ledger-service` has a **double-posting bug** in `JournalService` where both `JournalService` and `InMemoryJournalRepository` invoke `journal.applyEntry(entry)` on the same `Journal` instance, doubling every ledger posting made through the service layer.

---

## 3. Previous Audit and Sign-Off Review

- [`AUDIT-PLATFORM-2026-11-24-R3.md`](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/reports/AUDIT-PLATFORM-2026-11-24-R3.md): Verified 110/110 tests passing across Node.js (91), Flutter (12), and Java (7). R3 closed `AUD-PLAT-020` based on `MoneyTest`, but did not audit `JournalService` / `InMemoryJournalRepository` interaction or Flutter UI-to-API wiring in depth.
- [`SIGN-OFF-PHASE-A2-2026-11-24.md`](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/sign-off/SIGN-OFF-PHASE-A2-2026-11-24.md): Covers Node.js `payment-service` and `ledger-service` remediation; unaffected by the new Java/Flutter findings below.

---

## 4. Files and Modules Examined

- `backend/finsync-common/src/main/java/com/finsync/common/domain/Money.java`
- `backend/ledger-service/src/main/java/com/finsync/ledger/domain/JournalEntry.java`
- `backend/ledger-service/src/main/java/com/finsync/ledger/domain/Journal.java`
- `backend/ledger-service/src/main/java/com/finsync/ledger/application/JournalService.java`
- `backend/ledger-service/src/main/java/com/finsync/ledger/infrastructure/InMemoryJournalRepository.java`
- `backend/ledger-service/src/main/java/com/finsync/ledger/web/LedgerController.java`
- `mobile/finsync_mobile/lib/core/crypto/asymmetric_qr_verifier.dart`
- `mobile/finsync_mobile/lib/core/network/api_client.dart`
- `mobile/finsync_mobile/lib/features/payer/ui/payer_screen.dart`
- `mobile/finsync_mobile/lib/features/cashier/ui/cashier_screen.dart`
- `mobile/finsync_mobile/lib/features/courier/ui/courier_screen.dart`
- `mobile/finsync_mobile/lib/main.dart`

---

## 5. Findings Summary Table

| ID | Severity | Priority | Status | Category | Location |
|:---|:---:|:---:|:---:|:---|:---|
| `AUD-JAVA-001` | **HIGH** | P0 | NEW | Double-Entry Correctness (`INV-6`) | `JournalService.java:39-40,61-62` & `InMemoryJournalRepository.java:38-43` |
| `AUD-JAVA-002` | **HIGH** | P0 | NEW | Idempotency & Atomicity (`INV-6`) | `JournalService.java:47-66` |
| `AUD-JAVA-003` | **MEDIUM** | P1 | NEW | Persistence & Test Coverage | `InMemoryJournalRepository.java`, `LedgerController.java` |
| `AUD-MOB-001` | **HIGH** | P1 | NEW | Hardcoded Identities & Unwired Flows (`INV-3/5/7`) | `payer_screen.dart`, `cashier_screen.dart`, `courier_screen.dart` |
| `AUD-MOB-002` | **MEDIUM** | P1 | NEW | Offline Key Cache Fallback (`INV-4`) | `mobile/finsync_mobile/lib/main.dart:41-55` |
| `AUD-MOB-003` | **LOW** | P2 | NEW | SPKI ASN.1 Validation (`INV-4`) | `asymmetric_qr_verifier.dart:51-67` |

---

## 6. Detailed Findings

### `AUD-JAVA-001` — Double-Posting of Journal Entries in `JournalService`
- **Severity / Priority:** HIGH / P0
- **Status:** NEW
- **Category:** Correctness / Double-Entry Accounting (`INV-6`)
- **Location:** `backend/ledger-service/src/main/java/com/finsync/ledger/application/JournalService.java:39-40, 61-62` and `InMemoryJournalRepository.java:38-43`
- **Evidence:** Both `JournalService.postEntry` and `JournalService.postAtomicBatch` call `journal.applyEntry(entry)` and immediately call `repository.saveEntry(entry)`. `InMemoryJournalRepository.saveEntry` fetches the same `Journal` reference from `journalsById` and calls `journal.applyEntry(entry)` a second time.
- **Description & Impact:** Every entry posted through `JournalService` or `LedgerController` is applied twice to the journal's `balances` map and `entries` list, inflating all balances by 200%.
- **Conditions for Occurrence:** Any call to `JournalService.postEntry` or `JournalService.postAtomicBatch` backed by `InMemoryJournalRepository`.
- **Recommended Remediation:** Keep `journal.applyEntry(entry)` in one place only (inside the repository or domain service, not both) and add `JournalServiceTest` + `LedgerControllerTest` asserting exact single-application balances.
- **Verification Criteria:** `JournalServiceTest` verifies posting 250.00 ETB results in `RECEIVABLE = 250.00` (not `500.00`).

### `AUD-JAVA-002` — `postAtomicBatch` Missing Idempotency Recording & Partial Mutation on Failure
- **Severity / Priority:** HIGH / P0
- **Status:** NEW
- **Category:** Atomicity & Idempotency (`INV-6`)
- **Location:** `backend/ledger-service/src/main/java/com/finsync/ledger/application/JournalService.java:47-66`
- **Evidence:** `postAtomicBatch` checks `repository.hasProcessedIdempotencyKey(req.idempotencyKey())` at line 51, but never calls `repository.recordIdempotencyKey(...)` during commit (lines 58-64). Furthermore, `repository.findById(...)` is checked inside the mutation loop (line 59), meaning if item 2's journal is missing, item 1 has already mutated its `Journal`.
- **Impact:** Duplicate batch requests are re-applied; failed batches can leave partial mutations in memory.
- **Conditions for Occurrence:** Calling `postAtomicBatch` twice with the same `idempotencyKey`, or passing a batch where a later entry targets a nonexistent `journalId`.
- **Recommended Remediation:** Pre-resolve all target `Journal` instances before mutating any state, and record `idempotencyKey` for each committed entry atomically.
- **Verification Criteria:** JUnit 5 test confirming idempotent batch replay does not alter balances and invalid second journalId leaves first journal untouched.

### `AUD-JAVA-003` — Java `ledger-service` Uses In-Memory Storage Only Without Controller Tests
- **Severity / Priority:** MEDIUM / P1
- **Status:** NEW
- **Category:** Persistence / Verification Gap (`INV-6`)
- **Location:** `backend/ledger-service/src/main/java/com/finsync/ledger/infrastructure/InMemoryJournalRepository.java`, `web/LedgerController.java`
- **Evidence:** No JDBC/PostgreSQL `JournalRepository` implementation exists in `backend/ledger-service`, and no `LedgerControllerTest` (`@WebMvcTest` / MockMvc) exists.
- **Recommended Remediation:** Implement `PostgresJournalRepository` with `@Transactional` and add `LedgerControllerTest`.

### `AUD-MOB-001` — Flutter Screens Use Hardcoded Identities, Static Catalog, and Local-Only Courier/Till State
- **Severity / Priority:** HIGH / P1
- **Status:** NEW
- **Category:** Architecture / Invariant Enforcement (`INV-3`, `INV-5`, `INV-7`)
- **Location:** `mobile/finsync_mobile/lib/features/payer/ui/payer_screen.dart:28-29`, `cashier_screen.dart:22-30`, `courier_screen.dart:15-24, 42-60`
- **Evidence:** `PayerScreen` hardcodes `_payerId = 'user-payer-1'`; `CashierScreen` hardcodes `_merchantId`, `_cashierId`, `_catalog`, and tracks till open/drop/close only in widget state without calling `merchant-service` (:3004); `CourierScreen._verifyAndScanHandover` sets a local success message without calling `delivery-service` (:3006) `/scan` or `/settle`.
- **Recommended Remediation:** Wire `CashierScreen` and `CourierScreen` to `merchant-service` and `delivery-service` REST endpoints via `ApiClient`, and load catalog dynamically from backend.

### `AUD-MOB-002` — Flutter Public Key Startup Fallback Leaves `_verifier` Null
- **Severity / Priority:** MEDIUM / P1
- **Status:** NEW
- **Category:** Offline Cryptographic Verification (`INV-4`)
- **Location:** `mobile/finsync_mobile/lib/main.dart:41-55`
- **Evidence:** In `_loadPublicKey()`, the `catch (e)` block sets `_keyStatus = 'Using local public key cache (Offline Mode)'`, but `_verifier` remains `null` because no persisted PEM is loaded from secure storage. Subsequent calls to `PayerScreen._verifyToken` fail with `'Public key not loaded yet'`.
- **Recommended Remediation:** Persist fetched SPKI PEM in local storage (`shared_preferences` / `flutter_secure_storage`) and hydrate `_verifier` from cache on startup failure.

### `AUD-MOB-003` — SPKI Public Key Parser Slices Last 65 Bytes Without Full ASN.1 OID Verification
- **Severity / Priority:** LOW / P2
- **Status:** NEW
- **Category:** Cryptographic Hygiene (`INV-4`)
- **Location:** `mobile/finsync_mobile/lib/core/crypto/asymmetric_qr_verifier.dart:51-67`
- **Evidence:** `fromSpkiBytes` reads `spkiBytes.sublist(spkiBytes.length - 65)` instead of parsing the SPKI `ASN1Sequence` to verify the `secp256r1` (`1.2.840.10045.3.1.7`) OID and `ASN1BitString`.
- **Recommended Remediation:** Parse the SPKI ASN.1 structure using `ASN1Parser` and validate the curve OID.

---

## 7. Positive Observations

- `Money.java` cleanly enforces 2-decimal `BigDecimal` precision (`RoundingMode.HALF_UP`), eliminating IEEE 754 drift.
- `JournalEntry.java` enforces $\sum\text{Debits} = \sum\text{Credits} > 0$ and $\ge 2$ lines directly in the constructor.
- `AsymmetricQRVerifier.dart` accurately verifies live Node.js-issued NIST P-256 DER signatures offline in Dart.

---

## 8. Recommendations Separated from Confirmed Defects

- **Recommendation:** Add `spring-boot-starter-actuator` / readiness probes to `backend/ledger-service` before container orchestration.
- **Recommendation:** Add `shared_preferences` or `flutter_secure_storage` dependency to `mobile/finsync_mobile/pubspec.yaml` for persistent public-key caching.

---

## 9. Remediation Plan

1. **[P0] Fix `AUD-JAVA-001` & `AUD-JAVA-002`:** Remove duplicate `journal.applyEntry(entry)` call in `JournalService`, pre-validate all batch journals, record idempotency keys, and add `JournalServiceTest` + `LedgerControllerTest`.
2. **[P1] Fix `AUD-MOB-002` & `AUD-MOB-001`:** Persist public key cache in `main.dart` and wire `CashierScreen`/`CourierScreen` to live backend APIs.
3. **[P1] Fix `AUD-JAVA-003`:** Add PostgreSQL `JdbcTemplate` / JPA repository for Java `ledger-service`.

---

## 10. Audit Conclusion

**PARTIAL PASS WITH P0 FINDINGS IN NEW JAVA SERVICE LAYER.**
The existing Node.js baseline (91/91 tests) remains clean and signed off for Phase A2, while the newly added Java `ledger-service` and Flutter client require remediation of `AUD-JAVA-001`, `AUD-JAVA-002`, and `AUD-MOB-001`/`-002` via `/sign-off` before replacing any production path.

---

## 11. Verification Limitations

- Existing test suites were verified in R3 (`110/110` passing); no new tests were added or modified during this read-only audit.
- `JournalService` double-posting (`AUD-JAVA-001`) was identified via static code inspection because current `JournalEntryTest` tests `Journal` directly rather than `JournalService`.

---

## 12. References

- [`agent-handoffs/audit/master-audit.md`](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/master-audit.md)
- [`agent-handoffs/audit/reports/AUDIT-PLATFORM-2026-11-24-R3.md`](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/reports/AUDIT-PLATFORM-2026-11-24-R3.md)
- [`agent-handoffs/audit/sign-off/SIGN-OFF-PHASE-A2-2026-11-24.md`](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/sign-off/SIGN-OFF-PHASE-A2-2026-11-24.md)
