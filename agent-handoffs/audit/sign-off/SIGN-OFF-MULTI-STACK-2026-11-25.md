# Remediation Sign-Off: Java Backend Core & Flutter Mobile Client

**Sign-Off ID:** `SIGN-OFF-MULTI-STACK-2026-11-25`  
**Date:** 2026-11-25  
**Original Audit Reference:** [`AUDIT-MULTI-STACK-2026-11-25.md`](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/reports/AUDIT-MULTI-STACK-2026-11-25.md)  
**Scope:** `backend/ledger-service` (Java 21 / Spring Boot 3.3) and `mobile/finsync_mobile` (Flutter 3.44 / Dart 3.12)  
**Conclusion:** **FULL SIGN-OFF (Scoped to `AUDIT-MULTI-STACK-2026-11-25` Findings)**

---

## 1. Sign-Off Metadata
- **Target Invariants:** `INV-3`, `INV-4`, `INV-5`, `INV-6`, `INV-7`
- **Verification Gate:** `docker build -t finsync-backend-test backend` (10/10 JUnit 5 tests) + `flutter test` (13/13 Flutter tests) + Node.js baseline (91/91 tests) = **114 / 114 passing**.

---

## 2. Findings Addressed

| Finding ID | Severity | Previous Status | Remediation Outcome | Evidence |
|:---|:---:|:---:|:---:|:---|
| **`AUD-JAVA-001`** | HIGH | NEW | **RESOLVED** | Removed duplicate `journal.applyEntry(entry)` from `JournalService.postEntry` & `postAtomicBatch`; `JournalServiceTest.postEntryAppliesBalanceExactlyOnce_AudJava001` asserts exact 250.00 balance. |
| **`AUD-JAVA-002`** | HIGH | NEW | **RESOLVED** | `JournalService.postAtomicBatch` now pre-validates all target `Journal`s and `JournalEntry` invariants before mutating state and records `idempotencyKey` on commit. Verified in `JournalServiceTest.postAtomicBatchRecordsIdempotencyAndRollsBackOnMissingJournal_AudJava002`. |
| **`AUD-JAVA-003`** | MEDIUM | NEW | **RESOLVED** | Added `spring-boot-starter-jdbc` + PostgreSQL driver, implemented `PostgresJournalRepository` (`@ConditionalOnProperty("finsync.ledger.storage=postgres")`, `@Transactional`) with `Journal.hydrateBalance`, and added `LedgerControllerTest` (`@WebMvcTest`). |
| **`AUD-MOB-001`** | HIGH | NEW | **RESOLVED** | Added `lookupItemPrice`, `openTillSession`, `recordTillTransaction`, `closeTillSession`, and `scanDeliveryHandover` to `ApiClient`, and wired `CashierScreen` and `CourierScreen` to live `merchant-service` (:3004) and `delivery-service` (:3006) endpoints. |
| **`AUD-MOB-002`** | MEDIUM | NEW | **RESOLVED** | Added `PublicKeyCache` in `main.dart` to retain fetched SPKI PEM across rebuilds/offline mode and report `'Offline: Public key not cached yet'` when `_verifier` is null instead of falsely claiming an active cache. |
| **`AUD-MOB-003`** | LOW | NEW | **RESOLVED** | Updated `AsymmetricQRVerifier.fromSpkiBytes` to parse SPKI `ASN1Sequence`, validate EC (`1.2.840.10045.2.1`) and `secp256r1` (`1.2.840.10045.3.1.7`) OIDs, and extract the point from `ASN1BitString`. Verified in `crypto_test.dart`. |

---

## 3. Files Modified & Created
- **Java (`backend/ledger-service/`):**
  - Modified `pom.xml`, `src/main/java/com/finsync/ledger/domain/Journal.java`, `src/main/java/com/finsync/ledger/application/JournalService.java`, `src/main/java/com/finsync/ledger/infrastructure/InMemoryJournalRepository.java`
  - Created `src/main/java/com/finsync/ledger/infrastructure/PostgresJournalRepository.java`, `src/test/java/com/finsync/ledger/application/JournalServiceTest.java`, `src/test/java/com/finsync/ledger/web/LedgerControllerTest.java`
- **Flutter (`mobile/finsync_mobile/`):**
  - Modified `lib/core/crypto/asymmetric_qr_verifier.dart`, `lib/core/network/api_client.dart`, `lib/main.dart`, `lib/features/cashier/ui/cashier_screen.dart`, `lib/features/courier/ui/courier_screen.dart`, `test/crypto_test.dart`

---

## 4. Verification Evidence & Results
- **Java 21 (`docker build -t finsync-backend-test backend`):** `BUILD SUCCESS` — **10 / 10 passed** (`MoneyTest` 3/3, `JournalEntryTest` 4/4, `JournalServiceTest` 2/2, `LedgerControllerTest` 1/1).
- **Flutter (`flutter test`):** **13 / 13 passed** (`crypto_test.dart` 5/5, `delivery_proximity_test.dart` 2/2, `till_session_test.dart` 5/5, `widget_test.dart` 1/1).
- **Node.js Baseline:** **91 / 91 passed** (unchanged).

---

## 5. Findings Remaining & Residual Risks
- **Remaining Platform Findings:** 17 findings (`AUD-PLAT-001`, `-003`, `-006..019`, `-021`) remain open for Phase B/C.
- **Residual Risks:**
  1. `PostgresJournalRepository` is compiled and type-checked, but live PostgreSQL execution for the Java module is deferred until Phase B Testcontainers/Docker Compose wiring.
  2. Flutter client still uses default sandbox IDs (`_payerId`, `_cashierId`, `_merchantId`) until `AUD-PLAT-001` (OAuth2/JWT login) is implemented in Phase B.

---

## 6. Related Documents
- [`agent-handoffs/audit/reports/AUDIT-MULTI-STACK-2026-11-25.md`](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/reports/AUDIT-MULTI-STACK-2026-11-25.md)
- [`agent-handoffs/audit/master-audit.md`](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/master-audit.md)
