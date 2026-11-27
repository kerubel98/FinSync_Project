# Code Audit Report: NPG Card Pull, IPS Account Connect & Prepaid Payer Wallet

**Audit ID:** `AUDIT-NPG-PULL-2026-11-25`  
**Date:** 2026-11-25  
**Scope:** [`PLAN-NPG-PULL-PAYMENT-2026-11-25.md`](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/plan/PLAN-NPG-PULL-PAYMENT-2026-11-25.md) — `bank-gateway-service`, `user-service`, `ledger-service`, `payment-service`, `infra/postgres/schema.sql`  
**Governing Invariants:** INV-1, INV-2, INV-3, INV-4, INV-6  
**Verdict:** **QUALIFIED PASS (SANDBOX) — 5 NEW FINDINGS (1 CRITICAL, 3 HIGH, 1 MEDIUM)**

---

## 1. Audit Metadata & Scope
- **Trigger:** Context-free `/code-audit` following completion of `PLAN-NPG-PULL-PAYMENT-2026-11-25.md`.
- **Architecture Baseline:** [`ARCHITECTURE.md` (v3.0)](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/architecture/ARCHITECTURE.md).
- **Verification Baseline:** `npm run build --workspaces --if-present`, `npm test --workspaces --if-present` (**98/98 pass**), `npm run test:e2e` (**1/1 pass**) — **99/99 Node.js tests passing** against live Docker PostgreSQL (:5433), Redis (:6379), and Kafka (:9092).

---

## 2. Executive Summary
The dual-route fund pull (Route A: synchronous NPG card pull with tokenize-on-entry; Route B: one-time IPS KYC account connect + async webhook pull), prepaid `PAYER_BALANCE` double-entry ledger, and wallet payment push with two over-payment guards are cleanly structured, strictly typed (zero `any`), and pass all 99 Node.js tests.

However, runtime inspection identified **5 new defects** (`AUD-PULL-001` through `AUD-PULL-005`) that must be remediated before production readiness:
- **1 CRITICAL (`AUD-PULL-004`):** `ledger-service` `/api/v1/ledger/payer-credit` verifies `sub` and `pullRef` in `ethswitchAuthorityJWT`, but does **not** bind `authPayload.amount` to the credited `amount`.
- **3 HIGH (`AUD-PULL-001..003`):** `bank-gateway-service` webhooks acknowledge `200 OK` without forwarding to `ledger-service`; `user-service` stores `ConnectedAccount`/`PullRequest` in-memory and lacks signature verification on `/connect/callback`; `payment-service` wallet payment uses an in-memory nonce set and lacks caller auth / atomic compensation between `paymentPush` and `debitPayerWallet`.
- **1 MEDIUM (`AUD-PULL-005`):** Hardcoded dev fallback secrets for `ETHSWITCH_AUTHORITY_SECRET`, `ETHSWITCH_WEBHOOK_SECRET`, and `CONNECTION_TOKEN_SECRET`.

---

## 3. Previous Audit & Sign-Off Review
- `AUD-TODO-001` (`SIGN-OFF-MULTI-STACK-2026-11-25.md`): **CLOSED** (Java & Flutter).
- `SO-TODO-002` (`AUDIT-PLATFORM-2026-11-24-R3.md`): **OPEN** (17 platform findings, including `AUD-PLAT-001`, `AUD-PLAT-008`, `AUD-PLAT-013`, `AUD-PLAT-014` which intersect with the new endpoints).

---

## 4. Files & Modules Examined
- [`services/bank-gateway-service/src/ipayment-rail.ts`](file:///c:/Users/hp/Downloads/FinSync_Project/code/unpacked/finsync-app/services/bank-gateway-service/src/ipayment-rail.ts)
- [`services/bank-gateway-service/src/npg-card-tokenizer.ts`](file:///c:/Users/hp/Downloads/FinSync_Project/code/unpacked/finsync-app/services/bank-gateway-service/src/npg-card-tokenizer.ts)
- [`services/bank-gateway-service/src/ethswitch-gateway.ts`](file:///c:/Users/hp/Downloads/FinSync_Project/code/unpacked/finsync-app/services/bank-gateway-service/src/ethswitch-gateway.ts)
- [`services/bank-gateway-service/src/main.ts`](file:///c:/Users/hp/Downloads/FinSync_Project/code/unpacked/finsync-app/services/bank-gateway-service/src/main.ts)
- [`services/user-service/src/connected-account.ts`](file:///c:/Users/hp/Downloads/FinSync_Project/code/unpacked/finsync-app/services/user-service/src/connected-account.ts)
- [`services/user-service/src/pull-request.ts`](file:///c:/Users/hp/Downloads/FinSync_Project/code/unpacked/finsync-app/services/user-service/src/pull-request.ts)
- [`services/user-service/src/main.ts`](file:///c:/Users/hp/Downloads/FinSync_Project/code/unpacked/finsync-app/services/user-service/src/main.ts)
- [`services/ledger-service/src/main.ts`](file:///c:/Users/hp/Downloads/FinSync_Project/code/unpacked/finsync-app/services/ledger-service/src/main.ts)
- [`services/payment-service/src/main.ts`](file:///c:/Users/hp/Downloads/FinSync_Project/code/unpacked/finsync-app/services/payment-service/src/main.ts)
- [`infra/postgres/schema.sql`](file:///c:/Users/hp/Downloads/FinSync_Project/code/unpacked/finsync-app/infra/postgres/schema.sql)

---

## 5. Findings Summary Table

| Finding ID | Severity | Status | Category | Location | Title |
|:---|:---|:---|:---|:---|:---|
| `AUD-PULL-004` | **CRITICAL** | **NEW** | INV-1 / INV-6 Authority | `ledger-service/src/main.ts:191` | `payer-credit` does not bind `ethswitchAuthorityJWT.amount` to credited amount |
| `AUD-PULL-001` | **HIGH** | **NEW** | Orchestration / INV-6 | `bank-gateway-service/src/main.ts:172,219` | IPS and T+1 settlement webhooks do not forward credits/settlements to `ledger-service` |
| `AUD-PULL-002` | **HIGH** | **NEW** | Persistence & Auth | `user-service/src/main.ts:79,82,181` | In-memory `ConnectedAccount`/`PullRequest` state and unauthenticated `/connect/callback` |
| `AUD-PULL-003` | **HIGH** | **NEW** | Guard 2 & Atomicity | `payment-service/src/main.ts:64,404-435` | In-memory `walletPaymentNonces`, missing caller auth, non-atomic push+debit |
| `AUD-PULL-005` | **MEDIUM** | **NEW** | Secrets Hygiene | `ledger-service`, `bank-gateway-service`, `user-service` | Hardcoded dev fallback secrets for webhook/JWT/encryption keys |

---

## 6. Detailed Findings

### `AUD-PULL-004` — `payer-credit` Does Not Bind `ethswitchAuthorityJWT.amount` to Credited Amount
- **Severity:** CRITICAL (P0)
- **Status:** NEW
- **Category:** INV-1 (National Custody) / INV-6 (Ledger Integrity)
- **Location:** [`services/ledger-service/src/main.ts#L170-L194`](file:///c:/Users/hp/Downloads/FinSync_Project/code/unpacked/finsync-app/services/ledger-service/src/main.ts#L170-L194)
- **Evidence:** Line 191 checks `authPayload.sub !== b.userId || authPayload.pullRef !== b.pullRef`, but omits `authPayload.amount`.
- **Impact:** A caller possessing a valid EthSwitch authority JWT for 10 ETB could submit `amount: 100000` in the JSON body and inflate `PAYER_BALANCE` beyond the funds settled at EthSwitch.
- **Conditions for Occurrence:** Any `POST /api/v1/ledger/payer-credit` where `body.amount !== jwt.amount`.
- **Recommended Remediation:** Require `typeof authPayload.amount === "number"` and `Math.round(authPayload.amount * 100) === Math.round(b.amount * 100)`; return `403` on mismatch.
- **Verification Criteria:** Unit test sending mismatched `body.amount` with a valid JWT must fail with `403`.

### `AUD-PULL-001` — IPS & Settlement Webhooks Do Not Forward to `ledger-service`
- **Severity:** HIGH (P1)
- **Status:** NEW
- **Category:** Cross-Service Orchestration / INV-6
- **Location:** [`services/bank-gateway-service/src/main.ts#L172-L239`](file:///c:/Users/hp/Downloads/FinSync_Project/code/unpacked/finsync-app/services/bank-gateway-service/src/main.ts#L172-L239)
- **Evidence:** `/api/v1/ips/webhook` (line 172) and `/api/v1/settlement/webhook` (line 219) validate HMAC signatures and deduplicate, then return `200 OK` without calling `ledger-service` (`/payer-credit` or `/settlement-notify`).
- **Impact:** Async IPS pulls and T+1 settlements would be acknowledged as processed without updating `PAYER_BALANCE` or `MERCHANT_PAYABLE` in `ledger-service`.
- **Recommended Remediation:** Inject a ledger client into `bank-gateway-service` (with HTTP default + test stub) so `/ips/webhook` forwards `SUCCESS` events to `/api/v1/ledger/payer-credit` and `/settlement/webhook` forwards to `/api/v1/ledger/settlement-notify`.
- **Verification Criteria:** Integration test verifying webhook receipt triggers downstream ledger posting.

### `AUD-PULL-002` — In-Memory `ConnectedAccount`/`PullRequest` & Unauthenticated `/connect/callback`
- **Severity:** HIGH (P1)
- **Status:** NEW
- **Category:** Persistence & Callback Security
- **Location:** [`services/user-service/src/main.ts#L79-L82`](file:///c:/Users/hp/Downloads/FinSync_Project/code/unpacked/finsync-app/services/user-service/src/main.ts#L79-L82), [`L181`](file:///c:/Users/hp/Downloads/FinSync_Project/code/unpacked/finsync-app/services/user-service/src/main.ts#L181)
- **Evidence:** `linkedAccounts`, `connectedBySession`, `connectedByAccountId`, and `pullRequestsByKey` are in-memory `Map`s; `/api/v1/connect/callback` does not verify an EthSwitch HMAC-SHA256 signature.
- **Impact:** Service restart loses all connected accounts and pull idempotency keys; any caller knowing a `sessionId` can forge `AUTHORIZED` status.
- **Recommended Remediation:** Verify `X-EthSwitch-Signature` on `/api/v1/connect/callback` and persist `connected_accounts` and `pull_requests` to PostgreSQL (`infra/postgres/schema.sql`).
- **Verification Criteria:** Unsigned `/connect/callback` returns `403`; PostgreSQL round-trip test for `connected_accounts` and `pull_requests`.

### `AUD-PULL-003` — Per-Process `walletPaymentNonces`, Missing Caller Auth & Non-Atomic Push+Debit
- **Severity:** HIGH (P1)
- **Status:** NEW
- **Category:** Guard 2 / INV-6 Atomicity
- **Location:** [`services/payment-service/src/main.ts#L64`](file:///c:/Users/hp/Downloads/FinSync_Project/code/unpacked/finsync-app/services/payment-service/src/main.ts#L64), [`L404-L435`](file:///c:/Users/hp/Downloads/FinSync_Project/code/unpacked/finsync-app/services/payment-service/src/main.ts#L404-L435)
- **Evidence:** `walletPaymentNonces` is a process-local `Set<string>`, `payerId` is caller-supplied without Bearer JWT verification, and `paymentPush` (line 421) is followed by `debitPayerWallet` (line 426) without outbox/compensation if `debitPayerWallet` fails.
- **Impact:** Multi-instance deployments would bypass Guard 2; unauthenticated callers could spend another `payerId`'s wallet; network failure between push and debit leaves `PAYER_BALANCE` un-debited.
- **Recommended Remediation:** Use `redisNonceStore` (Redis `SET NX`) for Guard 2, require Bearer JWT matching `payerId`, and record a pending debit / outbox event before `paymentPush`.
- **Verification Criteria:** Redis-backed Guard 2 test + JWT subject mismatch `403` test.

### `AUD-PULL-005` — Hardcoded Dev Fallback Secrets
- **Severity:** MEDIUM (P2)
- **Status:** NEW
- **Category:** Secrets Management (correlates with `AUD-PLAT-014`)
- **Location:** `ledger-service/src/main.ts:13`, `bank-gateway-service/src/main.ts:8`, `user-service/src/main.ts:20,76`
- **Evidence:** `process.env.ETHSWITCH_AUTHORITY_SECRET ?? "dev-..."` and `CONNECTION_TOKEN_SECRET ?? "dev-..."` fall back silently in all environments.
- **Recommended Remediation:** Fail fast on startup when `NODE_ENV === "production"` and required secrets are unset.

---

## 7. Positive Observations
- **Zero `any` in new/modified files:** Strict TypeScript compilation passes across all 7 workspaces.
- **Card Data Hygiene:** `NPGCardTokenizer` validates PAN/CVV/expiry and never logs or persists raw card credentials.
- **Double-Entry DB Constraints:** `infra/postgres/schema.sql` enforces `PAYER` journal owner type and `posting_lines` account checks at the database level.
- **Backward Compatibility:** All 90 pre-existing tests + 9 new tests (99/99 total) pass with zero regressions.

---

## 8. Recommendations (Non-Defect)
- Add end-to-end HTTP integration tests spanning all 4 services (`user-service` → `bank-gateway-service` → `ledger-service` → `payment-service`) in `test/`.

---

## 9. Remediation Plan
1. **P0 (`AUD-PULL-004`):** Enforce `authPayload.amount === b.amount` in `ledger-service` `/payer-credit`.
2. **P1 (`AUD-PULL-001`):** Wire `bank-gateway-service` IPS & settlement webhooks to `ledger-service`.
3. **P1 (`AUD-PULL-002`):** Add HMAC signature verification to `/connect/callback` and PostgreSQL repositories for `connected_accounts` & `pull_requests`.
4. **P1 (`AUD-PULL-003`):** Move `walletPaymentNonces` to Redis `NX` and enforce Bearer JWT on `WALLET` payments.
5. **P2 (`AUD-PULL-005`):** Fail-closed production secret checks.

---

## 10. Audit Conclusion
**SANDBOX PASS / PRODUCTION BLOCKED.** Core domain logic and test coverage are solid (99/99 passing), but `AUD-PULL-004` (CRITICAL) and `AUD-PULL-001..003` (HIGH) must be resolved via `/sign-off` before advancing to production or Phase B.

---

## 11. Verification Limitations
- `NPG` and `IPS` bank interactions were tested against `SIMULATED_SANDBOX`, not live EthSwitch endpoints.
- Cross-service HTTP calls between `user-service`, `bank-gateway-service`, `ledger-service`, and `payment-service` were tested via per-service HTTP servers with injected stubs rather than a single multi-process harness.

---

## 12. References
- [`PLAN-NPG-PULL-PAYMENT-2026-11-25.md`](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/plan/PLAN-NPG-PULL-PAYMENT-2026-11-25.md)
- [`ARCHITECTURE.md` (v3.0)](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/architecture/ARCHITECTURE.md)
- [`master-audit.md`](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/master-audit.md)
