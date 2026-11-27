# Development Plan: v2.1 Bank-Locked Customer Balance Service

**Plan ID:** `PLAN-V2-1-BALANCE-SERVICE-2026-11-27`  
**Date:** 2026-11-27  
**Status:** `COMPLETED`  
**Target Services:** `balance-service` (new), `bank-gateway-service`, `payment-service`  
**Governing Invariants:** `INV-1` (National Custody Rule), `INV-2` (Beneficiary Lockdown), `INV-6` (Double-Entry Balance Constraint)

---

## 1. Objective & Requirements

In FinSync v2.1 (owned by EthSwitch), custodial wallet accounts are replaced with **"Top-Up Balance Locked at Customer Bank"**:
1. Customers top-up from their linked commercial bank account (CBE, Dashen, Awash, etc.).
2. The customer's bank executes a fund lock via EthSwitch (`IPaymentRail.lockFunds`), holding the funds in national bank custody.
3. FinSync records the lock in `balance-service` as the customer's available balance (`BalanceAccount`).
4. Payments and delivery escrow reserves draw from that balance (oldest lock first via `distribute()`), calling `settleFromLock(lockId, splits)` directly to the bank.
5. If any settlement partly fails, `needsAttention = true` freezes the account against double-spending until investigated.
6. Daily reconciliation (`reconcile()`) matches local lock balances against bank records (`lockRemaining()`).

---

## 2. Pre-Development Audit Check

- **Master Ledger Check:** Inspected [`agent-handoffs/audit/master-audit.md`](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/master-audit.md).
- **Invariant Invocations:**
  - `INV-1` (National Custody Rule): Banks hold 100% of the funds under cryptographic bank lock; FinSync maintains zero custodial balance.
  - `INV-6` (Double-Entry Balance Constraint): All balance adjustments preserve exact 2-decimal arithmetic via `Money` (`BigDecimal`).

---

## 3. Implementation Steps

1. **New Java Module `backend/balance-service`:**
   - Create `backend/balance-service/pom.xml` with Spring Boot 3.3.5 and `finsync-common` dependency.
   - Register module in root `backend/pom.xml`.
2. **Domain Layer:**
   - `BalanceLock`: `lockId`, `bankAccountId`, `remaining` (`Money`).
   - `Allocation`: `lockId`, `amount` (`Money`).
   - `BalanceReserve`: `reserveId`, `orderId`, `amount` (`Money`), status (`HELD`, `RELEASED`, `PAID`).
   - `BalanceAccount`: `userId`, `locks`, `reserves`, `needsAttention`, `total`, `reserved`, `available`, `addLock`, `reserve`, `releaseReserve`, `markReservePaid`, `plan(amount)`, `commit(allocations)`, `releasableLocks()`.
   - `TopUp`: `topUpId`, `userId`, `bankAccountId`, `amount`, `status` (`REQUESTED`, `LOCKED`, `FAILED`).
   - `IBalanceRail`: `lockFunds`, `settleFromLock`, `releaseRemainder`, `lockRemaining`.
   - `distribute(allocations, splits)`: Multi-lock allocation distribution algorithm.
3. **Application & Web Layer:**
   - `BalanceService`: orchestrates top-up, direct payments, order reserves, reserve payouts, lock releases, and daily reconciliation.
   - `BalanceController` (Port `:3008`):
     - `GET /health`
     - `GET /api/v1/balance/accounts/{userId}`
     - `POST /api/v1/balance/topup`
     - `POST /api/v1/balance/pay`
     - `POST /api/v1/balance/reserve`
     - `POST /api/v1/balance/reserves/{reserveId}/settle`
     - `POST /api/v1/balance/release-unused`
     - `POST /api/v1/balance/reconcile`
4. **Verification & Tests:**
   - Comprehensive JUnit 5 unit tests for `BalanceAccount`, `distribute()`, and `BalanceService`.
   - Controller web slice tests (`MockMvc`) validating REST contracts.
5. **Container Orchestration:**
   - Add `balance-service` container mapping to `:3008` in `docker-compose.yml` and `backend/Dockerfile`.

---

## 4. Audit & Verification Gate

- Run `mvn clean test` across `balance-service`.
- Run Flutter live backend integration test connecting to `:3008`.
- Register `AUD-TODO-007` in [`agent-handoffs/audit/reports/INDEX.md`](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/reports/INDEX.md).
