# Development Plan: Phase B — Platform Security, Caller Auth & Rail Orchestration

**Plan ID:** `PLAN-PHASE-B-SECURITY-2026-11-26`  
**Date:** 2026-11-26  
**Status:** `IN_PROGRESS`  
**Target Services:** `merchant-service`, `delivery-service`, `payment-service`, `ledger-service`, `user-service`, `tax-gateway-service`, `bank-gateway-service`  
**Governing Invariants:** `INV-1`, `INV-2`, `INV-3`, `INV-4`, `INV-5`, `INV-6`, `INV-7`

---

## 1. Objective & Requirements
Phase B transitions FinSync from an invariant-verified sandbox prototype to an end-to-end secure, authenticated, and resilient platform addressing the top outstanding findings in `agent-handoffs/audit/master-audit.md`:

1. **`AUD-PLAT-001` (CRITICAL) — Platform-Wide Caller Auth & Service Identity:**
   - Eliminate trust in unauthenticated request body caller IDs (`userId`, `cashierId`, `merchantId`, `courierId`).
   - Implement universal JWT/Bearer token authentication middleware across HTTP endpoints:
     - `merchant-service`: Cashier assignment, till shift open/close, and catalog management require authenticated `MERCHANT` or `CASHIER` token.
     - `delivery-service`: Delivery creation requires authenticated `PAYER` token; merchant confirmation requires `MERCHANT` token; pickup requires `COURIER` token; scan verification requires `PAYER` confirmation.
     - `ledger-service`: Endpoints require authorized service identity or verified role tokens.
2. **`AUD-PLAT-006` / `AUD-PLAT-010` (HIGH) — Bank-Backed Delivery Escrow & Strict FSM Rehydration:**
   - Connect `delivery-service` to `bank-gateway-service` to execute real escrow lock/split settlements via EthSwitch rails (`ILockAndSplitRail`).
   - Eliminate mutable property setters on `DeliveryOrder` during database rehydration, ensuring the state machine cannot be corrupted by repository hydrating.
3. **`AUD-PLAT-011` / `AUD-PLAT-015` (HIGH/MEDIUM) — Transactional Outbox Retry Loop & Kafka Event Orchestration:**
   - Decouple Kafka message dispatch from the database transaction boundary.
   - Implement exponential backoff retry loop with Dead Letter Queue (DLQ) for failed outbox entries.
   - Add consumer event handlers to process `PAYMENT_PAID` and `DELIVERY_SETTLED` events.
4. **`AUD-PLAT-013` (HIGH) — Cryptographic Pepper for National ID:**
   - Add server-side secret pepper (`NATIONAL_ID_PEPPER`) to SHA-256 National ID hashing in `user-service` to resist offline dictionary attacks.

---

## 2. Pre-Development Audit Check
Inspected [`agent-handoffs/audit/master-audit.md`](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/master-audit.md):
- Findings in Scope: `AUD-PLAT-001`, `AUD-PLAT-006`, `AUD-PLAT-010`, `AUD-PLAT-011`, `AUD-PLAT-013`, `AUD-PLAT-015`.
- Prior Audit Status: 17 outstanding platform findings remain; 0 blockers in current codebase.
- Test Baseline: **122 / 122 tests passing** (99 Node.js + 13 Flutter + 10 Java). All Phase A/A2 and NPG/IPS findings remain RESOLVED.

---

## 3. Invariant Constraints & Guardrails
- **INV-1 (National Custody):** Bank gateway and delivery escrow interactions must route through simulated EthSwitch rails; no custodial wallet holding.
- **INV-2 (Beneficiary Lockdown):** Cashiers can never be designated as payment or settlement beneficiaries.
- **INV-4 (Asymmetric QR):** Offline verification public keys and nonces remain cryptographically protected.
- **INV-5 (Cashier Separation):** Till session actions must bind strictly to the caller's JWT `sub` and validated `CASHIER` role.
- **INV-6 (Double-Entry Balance):** All outbox and ledger events must preserve $\sum \text{Debits} = \sum \text{Credits} \neq 0$.
- **INV-7 (Pre-Consumption Escrow):** Handover codes are burned only after verifying GPS distance $\le 100\text{m}$ and authentic payer confirmation.

---

## 4. Implementation Workstreams

### Workstream 1: Common Auth Middleware & Endpoint Hardening (`AUD-PLAT-001`, `AUD-PLAT-013`)
- Create shared token verification utility supporting RS256/HS256 Bearer JWTs with role-based access control (`ROLE_MERCHANT`, `ROLE_CASHIER`, `ROLE_PAYER`, `ROLE_COURIER`, `ROLE_SERVICE`).
- Protect `merchant-service` routes:
  - `POST /api/v1/merchants/:id/cashiers`: Require `MERCHANT` auth matching `merchantId`.
  - `POST /api/v1/merchants/:id/till/open`: Require `CASHIER` auth; extract `cashierId` from token `sub`.
  - `POST /api/v1/merchants/:id/till/transaction`: Require `CASHIER` auth.
  - `POST /api/v1/merchants/:id/till/close`: Require `CASHIER` auth.
- Protect `delivery-service` routes:
  - `POST /api/v1/deliveries`: Extract `payerId` from token `sub`.
  - `POST /api/v1/deliveries/:id/merchant-confirm`: Require `MERCHANT` auth matching order's merchant.
  - `POST /api/v1/deliveries/:id/pickup`: Require `COURIER` auth; extract `courierId` from token `sub`.
  - `POST /api/v1/deliveries/:id/scan`: Require `COURIER` auth with payer signature/confirmation.
- Add `NATIONAL_ID_PEPPER` environment variable and peppered hashing in `user-service`.

### Workstream 2: Delivery Escrow Bank Rail Integration (`AUD-PLAT-006`, `AUD-PLAT-010`)
- Inject `IEscrowGatewayClient` into `delivery-service` to call `bank-gateway-service` `/api/v1/escrow/lock` upon order creation and `/api/v1/escrow/settle` upon delivery scan.
- Replace public property setters in `DeliveryOrder` with private fields and immutable factory/hydration methods.

### Workstream 3: Transactional Outbox Retry & DLQ (`AUD-PLAT-011`, `AUD-PLAT-015`)
- Enhance `TransactionalOutboxWorker` in `payment-service`:
  - Add retry counter `retry_count` and `max_retries = 5`.
  - Add exponential backoff before retrying failed event dispatches.
  - Move permanently failing events to an outbox Dead Letter Queue table (`outbox_dlq`).

---

## 5. Verification Commands
```powershell
Set-Location "c:\Users\hp\Downloads\FinSync_Project\code\unpacked\finsync-app"
npm run build --workspaces --if-present
npm test --workspaces --if-present
npm run test:e2e
```
