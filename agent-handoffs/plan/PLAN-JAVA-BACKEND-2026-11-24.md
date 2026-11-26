# Development Plan: Phase 2 Java Backend Core Migration (Hexagonal Architecture)

**Plan ID:** `PLAN-JAVA-BACKEND-2026-11-24`  
**Date:** 2026-11-24  
**Status:** `COMPLETED`  
**Target Scope:** `backend/` (Java 21, Spring Boot 3.3, Multi-Module Maven, Hexagonal Architecture)  
**Governing Invariants:** `INV-1` (National Custody), `INV-6` (Double-Entry Balance Constraint)  
**Target Audited Defect Remediation:** `AUD-PLAT-020` (Money stored as floating-point), `AUD-PLAT-005` (Atomic Double-Entry Batch & Idempotency)  

---

## 1. Objective & Requirements

Transition FinSync's core transaction processing and financial books from TypeScript/Node.js to **enterprise-grade Java 21 & Spring Boot 3**:
1. **Precision Banking Arithmetic (`AUD-PLAT-020`):**
   - Replace JavaScript IEEE 754 floating-point `number` with immutable `java.math.BigDecimal` monetary value objects scaled to 2 decimal places with `RoundingMode.HALF_UP`.
2. **Double-Entry Constraint (`INV-6`):**
   - Enforce $\sum \text{Debits} = \sum \text{Credits} > 0$ at the domain entity boundary before database persistence.
   - Enforce atomic transaction boundaries (`@Transactional`) ensuring outbox events and journal lines commit together or roll back completely.
3. **Hexagonal Architecture (Ports & Adapters):**
   - Pure domain model without framework dependencies (`com.finsync.ledger.domain`).
   - Use cases and invariant gates (`com.finsync.ledger.application`).
   - PostgreSQL and Kafka infrastructure adapters (`com.finsync.ledger.infrastructure`).
   - Spring Web REST API (`com.finsync.ledger.web`).

---

## 2. Pre-Development Audit Check

- **Master Ledger Status:** Inspected [`agent-handoffs/audit/master-audit.md`](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/master-audit.md).
- **Target Open Findings Addressed:**
  - `AUD-PLAT-020` (LOW): Floating-point risk in monetary math. Fully eliminated via `Money` (`BigDecimal`).
  - `AUD-PLAT-005` (CRITICAL / Resolved in TS, hardening in Java): Batch idempotency key tracking and atomic rollback.
  - `AUD-PLAT-012` (HIGH): Constraint gaps in double-entry books. Enforced via domain invariants and schema check constraints.

---

## 3. Project Structure

```
backend/
├── pom.xml                               # Parent POM (Java 21, Spring Boot 3.3.0, JUnit 5)
├── finsync-common/                       # Shared Domain Value Objects & Exceptions
│   ├── pom.xml
│   └── src/main/java/com/finsync/common/
│       ├── domain/Money.java             # Immutable 2-decimal BigDecimal wrapper
│       └── exception/                    # InvariantViolationException, etc.
└── ledger-service/                       # Double-Entry Core Service (INV-6)
    ├── pom.xml
    └── src/
        ├── main/java/com/finsync/ledger/
        │   ├── domain/                   # Journal, JournalEntry, PostingLine, AccountType
        │   ├── application/              # LedgerPostingUseCase, ReconciliationUseCase
        │   ├── infrastructure/           # PostgresJournalRepository (HikariCP, JDBC)
        │   └── web/                      # LedgerController (REST API matching :3005)
        └── test/java/com/finsync/ledger/
            ├── domain/JournalTest.java   # Strict double-entry assertions
            └── web/LedgerControllerTest.java # REST endpoint integration test
```

---

## 4. Verification Commands

```bash
docker run --rm -v "${PWD}/backend:/app" -w /app maven:3.9-eclipse-temurin-21-alpine mvn clean test
```

Expected Outcome: All JUnit 5 tests pass, verifying exact 2-decimal precision and double-entry balance constraints.
