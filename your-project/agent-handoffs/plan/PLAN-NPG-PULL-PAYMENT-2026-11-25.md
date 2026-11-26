# Development Plan: Dual Payment Pull Routes — NPG (Card) & IPS (Digital Account)

**Plan ID:** `PLAN-NPG-PULL-PAYMENT-2026-11-25`  
**Date:** 2026-11-25  
**Revised:** 2026-11-25 (Route Architecture Clarification)  
**Status:** `PLANNED`  
**Author:** Principal Architect + Staff Engineer (Antigravity)  
**Target Services:**  
- `user-service` (:3001) — IPS Account Connect, KYC pack dispatch, card token vault (NPG)  
- `bank-gateway-service` (:3002) — Dual-rail routing: NPG card pull + IPS account pull, fund lock → credit flow  
- `ledger-service` (:3005) — EthSwitch-authorized payer credit ledger + balance control  
- `payment-service` (:3003) — Payment API → EthSwitch settlement account routing (both rails)  

**Governing Invariants:** INV-1, INV-2, INV-3, INV-4, INV-6  

---

## 1. Route Architecture Overview

There are **two independent, parallel payment pull routes** through EthSwitch. They share the same downstream payer ledger and payment settlement path but differ in how the user authenticates and how funds are pulled.

```
┌─────────────────────────────────────────────────────────────────────┐
│                        FinSync Platform                             │
│                                                                     │
│  User registers ──► Chooses pull route:                            │
│                                                                     │
│   ┌─────────────────────────┐   ┌──────────────────────────────┐   │
│   │  ROUTE A: NPG (Card)    │   │  ROUTE B: IPS (Digital)      │   │
│   │  ATM Card PAN + CVV     │   │  Bank Account Connect        │   │
│   │  Card network pull      │   │  KYC Pack → Bank auth        │   │
│   │  Direct debit via switch│   │  → Redirect → Authorization  │   │
│   └────────────┬────────────┘   └──────────────┬───────────────┘   │
│                │                               │                   │
│                └──────────────┬────────────────┘                   │
│                               ▼                                    │
│              EthSwitch Fund Lock → Payer Ledger Credit             │
│              PAYER_BALANCE credited (EthSwitch authority)          │
│                               │                                    │
│                               ▼                                    │
│              Payment via EthSwitch settlement account              │
│              (2 over-payment guards on both routes)                │
└─────────────────────────────────────────────────────────────────────┘
```

---

## 2. Objective & Requirements

### 2.1 — ROUTE A: NPG Card Pull

**What it is:** A standalone, independent pull route where the user provides their **ATM card PAN and CVV**. EthSwitch processes this through the **National Payment Gateway (NPG)** card network — no bank account linking or KYC redirect is required. This is a card-present-equivalent debit pull.

**Flow:**
1. User initiates a fund pull and selects "Card (NPG)" route.
2. User provides **card PAN** and **CVV** (entered in-app, never stored; tokenized immediately).
3. FinSync calls EthSwitch NPG card endpoint: `POST /npg/card/pull`.
4. EthSwitch validates the card, debits the issuing bank via the card network.
5. EthSwitch sends a fund lock confirmation to FinSync (`pullRef`).
6. FinSync credits `PAYER_BALANCE` in `ledger-service` using EthSwitch authority.

**Security note — PAN/CVV handling:**
- PAN and CVV are **never logged or persisted**.
- Tokenized to an `npgCardToken` (EthSwitch-issued single-use token) immediately on receipt.
- The raw PAN/CVV traverses FinSync's API layer for the minimum possible time (tokenize-on-entry).

---

### 2.2 — ROUTE B: IPS Digital Account Connect + Pull

**What it is:** A digital account-to-account pull route using the **Instant Payment System (IPS)**. The user links their bank account to FinSync. This requires a one-time authorization handshake between FinSync/EthSwitch and the user's bank.

**Account Connect sub-flow (one-time):**
1. User registers and initiates Account Connect: provides bank code + account reference.
2. FinSync packages a **KYC Pack** (signed JWT: hashed National ID + proofs) and submits to EthSwitch IPS.
3. EthSwitch forwards the KYC pack to the user's bank.
4. The bank sends an **authentication request** back to the user (OTP / bank app challenge).
5. User completes authentication; bank redirects back to FinSync with an authorization decision.
6. On **AUTHORIZED**: EthSwitch records authorization; FinSync stores a `connectionToken` (AES-256-GCM encrypted) for future pulls.
7. On **REJECTED**: linked account stays `PENDING`; user may retry.

**Fund Pull sub-flow (recurring, after account is authorized):**
1. User initiates pull → `POST /api/v1/users/:userId/pull-funds`.
2. FinSync calls EthSwitch IPS: `POST /ips/pull`.
3. EthSwitch sends a **fund lock request** to the originating bank.
4. Bank debits payer's account; signals EthSwitch.
5. EthSwitch sends a **push webhook** to FinSync with `pullRef` and confirmed amount.
6. FinSync verifies webhook HMAC-SHA256 signature + Redis idempotency → credits `PAYER_BALANCE`.

---

### 2.3 — Shared: Payment via EthSwitch Settlement Account

Regardless of which pull route credited the `PAYER_BALANCE`, payment works the same way for both:

1. User initiates payment (via signed QR token — INV-4).
2. `payment-service` checks `PAYER_BALANCE ≥ amount` (Guard 1).
3. `payment-service` dispatches to EthSwitch settlement endpoint (Guard 2 — nonce).
4. EthSwitch's settlement account acts as the central counterparty for participating banks.
5. On settlement: `ledger-service` posts `DR PAYER_BALANCE / CR ETHSWITCH_SETTLEMENT`.

---

## 3. Pre-Development Audit Check

| Finding ID | Subsystem | Status | Relevance to this plan |
|:---|:---|:---|:---|
| AUD-PLAT-006 | INV-1 (bank rail) | **PARTIAL** | Fund lock simulated in `delivery-service`; both new pull routes use real `IPaymentRail.lockFunds()` path — directly addresses this finding |
| AUD-PLAT-001 | INV-5 (cashier auth) | PARTIAL | Auth gap — new payer endpoints must include bearer token gate |
| AUD-JAVA-001..003 | Java backend | OPEN | Out of scope for Node services; no dependency |

**Decision:** AUD-PLAT-006 is directly addressed by both pull routes. Auth gate (AUD-PLAT-001) will be added to all new payer-facing endpoints in the same implementation pass.

---

## 4. Invariant Constraints & Guardrails

| Invariant | How it applies |
|:---|:---|
| **INV-1 — National Custody** | On NPG: issuing bank holds funds; EthSwitch debits via card network. On IPS: linked bank holds funds; EthSwitch lock-and-debit. FinSync **never holds the funds** — the `PAYER_BALANCE` ledger account is a *claim record* backed by an EthSwitch `pullRef`, not a deposit. |
| **INV-2 — Beneficiary Lockdown** | Payment from pulled balance still flows only to authorized `MerchantAccount` destinations. User cannot direct to arbitrary accounts. |
| **INV-3 — Authority of Price** | Pull amounts are user-specified top-ups. Payment amounts still resolve exclusively from inventory catalog (`IPriceSource`). |
| **INV-4 — Asymmetric QR** | Pull-triggered payments still require a signed QR token at the payment-service boundary. |
| **INV-6 — Double-Entry Balance** | Pull credit: `DR ETHSWITCH_PAYABLE / CR PAYER_BALANCE`. Payment debit: `DR PAYER_BALANCE / CR ETHSWITCH_SETTLEMENT`. ΣD = ΣC ≠ 0 enforced at PostgreSQL constraint level on every posting. |

---

## 5. Architecture & Sequence Flows

### 5.1 — ROUTE A: NPG Card Pull (Sequence)

```
User App    user-service    bank-gateway-service    EthSwitch NPG    Issuing Bank
   │               │                │                     │                │
   │── POST /pull-funds ────────────►│                     │                │
   │   { route: "NPG",              │                     │                │
   │     pan, cvv, amount,          │                     │                │
   │     idempotencyKey }           │                     │                │
   │               │                │                     │                │
   │               │── Tokenize PAN/CVV (never persist)   │                │
   │               │── Validate idempotencyKey (Redis)     │                │
   │               │── pullFundsNPG(npgToken, amount) ────►│                │
   │               │                │                     │── card debit ──►│
   │               │                │                     │◄── approved ───│
   │               │                │◄── { pullRef,       │                │
   │               │                │     status:"LOCK_OK"}│               │
   │               │◄── { pullRef } │                     │                │
   │               │── POST /ledger/payer-credit           │                │
   │               │   { userId, pullRef, amount,          │                │
   │               │     ethswitchAuthority }              │                │
   │               │── DR ETHSWITCH_PAYABLE                │                │
   │               │── CR PAYER_BALANCE                    │                │
   │◄── { balance }│                │                     │                │
```

### 5.2 — ROUTE B: IPS Account Connect (One-time, Sequence)

```
User App    user-service    bank-gateway-service    EthSwitch IPS    User's Bank
   │               │                │                     │                │
   │── POST /connect-account ───────►│                     │                │
   │   { bankCode, accountRef }     │                     │                │
   │               │── issueKYCPack()                      │                │
   │               │── initiateIPSConnect(kycJWT) ────────►│                │
   │               │                │                     │── KYC pack ───►│
   │               │                │                     │◄── auth req ───│
   │               │                │◄── { sessionId,     │                │
   │               │                │     redirectUrl }   │                │
   │◄── { redirectUrl }─────────────│                     │                │
   │── [user visits redirectUrl]    │                     │                │
   │── [user authenticates at bank] │                     │                │
   │                                                      │◄── user auth ──│
   │                                                      │── approved ───►│
   │── POST /connect/callback ──────►│                     │                │
   │   { sessionId, status:"AUTHORIZED", connectionToken } │                │
   │               │── LinkedAccount.status = AUTHORIZED   │                │
   │               │── Store encrypted connectionToken     │                │
   │◄── { linkedAccountId, status }  │                    │                │
```

### 5.3 — ROUTE B: IPS Fund Pull (Recurring, Sequence)

```
User App    user-service    bank-gateway-service    EthSwitch IPS    User's Bank
   │               │                │                     │                │
   │── POST /pull-funds ────────────►│                     │                │
   │   { route: "IPS",              │                     │                │
   │     linkedAccountId, amount,   │                     │                │
   │     idempotencyKey }           │                     │                │
   │               │── Validate account AUTHORIZED         │                │
   │               │── Validate idempotencyKey (Redis)     │                │
   │               │── pullFundsIPS(connectionToken, amt) ►│                │
   │               │                │                     │── fund lock ──►│
   │               │                │                     │◄── approved ───│
   │               │                │                     │                │
   │               │  ◄── Async webhook push ─────────────│                │
   │               │  POST /pull/webhook                   │                │
   │               │  { pullRef, status:"CREDITED",        │                │
   │               │    amount, userId, signature }        │                │
   │               │── Verify HMAC-SHA256 signature        │                │
   │               │── Check Redis idempotency (pullRef)   │                │
   │               │── POST /ledger/payer-credit           │                │
   │               │   { pullRef, amount, ethswitchAuth }  │                │
   │               │── DR ETHSWITCH_PAYABLE                │                │
   │               │── CR PAYER_BALANCE                    │                │
   │◄── { balance } (via polling or push notification)    │                │
```

### 5.4 — Payment via EthSwitch Settlement (Both Routes, Sequence)

```
User App    payment-service    ledger-service    bank-gateway-service    EthSwitch
   │               │                 │                   │                   │
   │── POST /pay ──►│                 │                   │                   │
   │  { qrToken,   │                 │                   │                   │
   │    source:"PAYER_BALANCE",       │                   │                   │
   │    amount }   │                 │                   │                   │
   │               │── Validate QR token (INV-4) ────────│                   │
   │               │── GET /payer/:userId/balance ───────►│                   │
   │               │◄── { balance } [Guard 1: balance≥amt]│                   │
   │               │── Resolve price from catalog (INV-3) │                   │
   │               │── payViaNPG(payerRef, merchant, amt) ►│                  │
   │               │                │                   │── POST /transfers/push
   │               │                │                   │   [Guard 2: nonce check]
   │               │                │                   │◄── { ok, railRef }│
   │               │── POST /ledger/postings ────────────►│                   │
   │               │   event: "SETTLED" (payer context)   │                   │
   │               │   DR PAYER_BALANCE / CR ETHSWITCH_SETTLEMENT             │
   │◄── { ok, paymentRef }                               │                   │
```

### 5.5 — EthSwitch Over-Payment Guards (Both Routes)

| Guard | Applies to | Where enforced | Mechanism |
|:---|:---|:---|:---|
| **Guard 1 — Balance pre-check** | Pull + Payment | FinSync `ledger-service` pre-flight | FinSync reads `PAYER_BALANCE`; rejects if `< amount` before dispatching to EthSwitch |
| **Guard 2 — Nonce idempotency** | Pull + Payment | FinSync Redis + EthSwitch NPG/IPS | Each `pullRef` / `paymentRef` is single-use; FinSync marks nonce consumed in Redis; EthSwitch independently rejects duplicate nonce |

---

## 6. Implementation Steps

### Step 1 — Extend `IPaymentRail` interface
**File:** `services/bank-gateway-service/src/ipayment-rail.ts`

Add four new methods to cover both routes:

```typescript
// ROUTE A: NPG card pull
pullFundsNPG(
  npgCardToken: string,
  amount: number,
  idempotencyKey: string
): Promise<{ pullRef: string; status: "LOCK_OK" | "FAILED"; reason?: string }>;

// ROUTE B: IPS account connect (one-time)
initiateIPSConnect(
  userId: string,
  bankCode: string,
  kycPackJWT: string
): Promise<{ sessionId: string; redirectUrl: string }>;

// ROUTE B: IPS fund pull (recurring)
pullFundsIPS(
  connectionToken: string,
  amount: number,
  idempotencyKey: string
): Promise<{ pullRef: string; status: "LOCK_PENDING" | "FAILED"; reason?: string }>;

// Shared: pay via EthSwitch settlement account (NPG transport)
payViaNPGSettlement(
  payerBalanceRef: string,
  merchantSettlementAccountId: string,
  amount: number,
  paymentRef: string
): Promise<RailResult>;
```

### Step 2 — Implement NPG card pull in `EthSwitchGateway`
**File:** `services/bank-gateway-service/src/ethswitch-gateway.ts`

- **Sandbox mode:** Tokenizes PAN+CVV to `npg-token-<uuid>`, simulates card debit, returns `pullRef`.
- **HTTP mode:** `POST https://npg.ethswitch.et/card/pull` with `{ npgCardToken, amount, idempotencyKey }`.
- PAN/CVV are accepted at the API boundary, tokenized immediately, never stored or logged.

### Step 3 — Implement IPS connect + pull in `EthSwitchGateway`
**File:** `services/bank-gateway-service/src/ethswitch-gateway.ts`

- `initiateIPSConnect()`: sandbox returns `{ sessionId: uuid, redirectUrl: "https://finsync.et/connect/callback?session=..." }`; HTTP calls `POST https://ips.ethswitch.et/connect/initiate`.
- `pullFundsIPS()`: sandbox simulates async lock; HTTP calls `POST https://ips.ethswitch.et/pull`.

### Step 4 — Add Card Tokenization (NPG-specific)
**File (new):** `services/bank-gateway-service/src/npg-card-tokenizer.ts`

```typescript
export class NPGCardTokenizer {
  // Calls EthSwitch NPG tokenize endpoint (or sandbox stub)
  // Returns single-use npgCardToken; never stores PAN/CVV
  async tokenize(pan: string, cvv: string, expiry: string): Promise<string>;
}
```

### Step 5 — Add NPG Card Pull API to `user-service`
**File:** `services/user-service/src/main.ts`

```
POST /api/v1/users/:userId/pull-funds
  Body (NPG route):  { route: "NPG", pan, cvv, expiry, amount, idempotencyKey }
  Body (IPS route):  { route: "IPS", linkedAccountId, amount, idempotencyKey }

  → Validates bearer token (auth gate)
  → For NPG: tokenizes PAN/CVV immediately via NPGCardTokenizer (raw card data cleared)
  → For IPS: validates linkedAccount AUTHORIZED
  → Calls bank-gateway-service appropriate pull method
  ← { pullRef, status, estimatedCreditMs }
```

### Step 6 — Add IPS Account Connect API to `user-service`
**File:** `services/user-service/src/main.ts`

```
POST /api/v1/users/:userId/connect-account  (IPS only)
  Body: { bankCode, accountRef }
  → Issues KYC pack; calls bank-gateway-service.initiateIPSConnect()
  ← { sessionId, redirectUrl, linkedAccountId }

POST /api/v1/connect/callback  (EthSwitch/bank redirect, IPS only)
  Body: { sessionId, status: "AUTHORIZED"|"REJECTED", connectionToken }
  → Marks LinkedBankAccount + ConnectedAccount status
  ← { userId, linkedAccountId, status }
```

### Step 7 — Add Webhook Handler in `bank-gateway-service` (IPS only)
**File:** `services/bank-gateway-service/src/main.ts`

```
POST /api/v1/ips/webhook
  Headers: X-EthSwitch-Signature: <HMAC-SHA256>
  Body: { pullRef, status, amount, userId, timestamp }
  → Verifies HMAC-SHA256 signature (EthSwitch shared secret)
  → Checks Redis: pullRef already processed?
  → On "CREDITED": calls ledger-service payer-credit
  → Marks pullRef processed in Redis (TTL 48h)
```

> **NPG route** does not need a webhook: the card pull is **synchronous** — EthSwitch returns `LOCK_OK` in the initial response, so the ledger credit follows immediately in the same request flow.

### Step 8 — Add Payer Ledger to `ledger-service`
**File:** `services/ledger-service/src/main.ts`

```
POST /api/v1/ledger/payer-credit
  Body: { userId, pullRef, amount, route: "NPG"|"IPS", ethswitchAuthority }
  → Verifies ethswitchAuthority JWT (RS256, EthSwitch public key)
  → Checks pullRef idempotency in DB (pull_requests table)
  → Posts atomic double-entry:
      DR  ETHSWITCH_PAYABLE    amount
      CR  PAYER_BALANCE        amount
  ← { entryId, userId, newBalance }

GET /api/v1/ledger/payer/:userId/balance
  → Returns PAYER_BALANCE net balance
  ← { userId, balance, currency: "ETB" }
```

New payer journal accounts (`ownerType = "PAYER"`):
- `ETHSWITCH_PAYABLE` — what EthSwitch has authorized to credit (increases on pull)
- `PAYER_BALANCE` — spendable balance (increases on pull, decreases on payment)
- `ETHSWITCH_SETTLEMENT` — outflows on payment settlement

### Step 9 — Enhance `payment-service` for Payer Balance Route
**File:** `services/payment-service/src/main.ts`

Extend existing `/api/v1/payments/pay`:
- Accept optional `paymentSource: "PAYER_BALANCE"`.
- If `PAYER_BALANCE`: pre-check balance via ledger-service (Guard 1).
- After QR token validation (INV-4), call `bank-gateway-service.payViaNPGSettlement()`.
- On success: post ledger debit `DR PAYER_BALANCE / CR ETHSWITCH_SETTLEMENT`.

### Step 10 — New Domain Entities

**File (new):** `services/user-service/src/connected-account.ts` (IPS only)

```typescript
export enum ConnectionStatus {
  PENDING = "PENDING",
  AUTHORIZED = "AUTHORIZED",
  REJECTED = "REJECTED",
  REVOKED = "REVOKED"
}

export class ConnectedAccount {
  readonly connectionId: string;        // UUID
  readonly userId: string;
  readonly linkedAccountId: string;
  readonly sessionId: string;           // IPS redirect session ID
  private encryptedToken: string;       // connectionToken, AES-256-GCM
  status: ConnectionStatus;
  readonly createdAt: Date;
  authorizedAt?: Date;
}
```

**File (new):** `services/user-service/src/pull-request.ts` (shared)

```typescript
export enum PullRoute { NPG = "NPG", IPS = "IPS" }
export enum PullStatus { PENDING = "PENDING", CREDITED = "CREDITED", FAILED = "FAILED" }

export class PullRequest {
  readonly pullRequestId: string;
  readonly userId: string;
  readonly route: PullRoute;
  readonly amount: number;
  readonly idempotencyKey: string;
  pullRef?: string;         // assigned by EthSwitch on success
  status: PullStatus;
  readonly createdAt: Date;
  creditedAt?: Date;
}
```

### Step 11 — Tests

| Test file | Coverage |
|:---|:---|
| `services/bank-gateway-service/src/npg-card-pull.test.ts` | Card tokenization, NPG pull sandbox, idempotency, failed card |
| `services/bank-gateway-service/src/ips-connect-pull.test.ts` | IPS connect, callback, pull, webhook HMAC validation |
| `services/user-service/src/pull-funds.test.ts` | NPG pull endpoint, IPS pull endpoint, auth gate, duplicate idempotencyKey |
| `services/user-service/src/connect-account.test.ts` | IPS connect flow, callback AUTHORIZED + REJECTED paths |
| `services/ledger-service/src/payer-ledger.test.ts` | Payer credit (NPG + IPS), balance query, double-entry constraint, pullRef idempotency |
| `services/payment-service/src/payer-balance-payment.test.ts` | Guard 1 (insufficient balance rejection), Guard 2 (nonce replay rejection), successful NPG settlement |

---

## 7. Data Model Changes

### 7.1 — New PostgreSQL Tables

```sql
-- IPS: Connected accounts (bank auth session + connectionToken)
CREATE TABLE connected_accounts (
  connection_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            UUID NOT NULL,
  linked_account_id  UUID NOT NULL,
  session_id         TEXT NOT NULL UNIQUE,          -- IPS redirect session
  encrypted_token    TEXT,                          -- AES-256-GCM connectionToken
  status             TEXT NOT NULL DEFAULT 'PENDING',
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  authorized_at      TIMESTAMPTZ
);

-- Shared: Pull fund requests (idempotency + audit trail)
CREATE TABLE pull_requests (
  pull_ref           TEXT PRIMARY KEY,              -- EthSwitch-issued
  user_id            UUID NOT NULL,
  route              TEXT NOT NULL,                 -- 'NPG' | 'IPS'
  idempotency_key    TEXT NOT NULL UNIQUE,
  amount             NUMERIC(18,2) NOT NULL CHECK (amount > 0),
  status             TEXT NOT NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  credited_at        TIMESTAMPTZ
);
```

### 7.2 — Existing Table Extensions

```sql
-- Extend journal owner_type for payer ledger
ALTER TYPE journal_owner_type ADD VALUE IF NOT EXISTS 'PAYER';
```

---

## 8. Security Controls

| Control | Implementation |
|:---|:---|
| **PAN/CVV never persisted** | Raw card data accepted at API boundary → `NPGCardTokenizer.tokenize()` → `npgCardToken` only. No logging of PAN/CVV. |
| **connectionToken encryption** | AES-256-GCM, key from KMS env var; plaintext never stored |
| **IPS webhook signature** | HMAC-SHA256 with EthSwitch shared secret; requests with invalid/missing signature rejected 403 |
| **ethswitchAuthority JWT** | RS256 signed by EthSwitch; FinSync verifies with published EthSwitch public key; required for every ledger credit |
| **Pull idempotency (Redis)** | `pullRef` marked in Redis (TTL 48h) before ledger credit is posted |
| **Pull idempotency (DB)** | `pull_requests.idempotency_key` UNIQUE constraint provides durable dedup |
| **Guard 1 — Balance pre-check** | FinSync reads `PAYER_BALANCE`; rejects if `< amount` before calling EthSwitch |
| **Guard 2 — Nonce gate** | Each `paymentRef` stored in Redis nonce cache (single-use, same mechanism as QR token nonce INV-4); EthSwitch independently enforces |
| **Bearer token gate** | All new payer endpoints require `Authorization: Bearer <JWT>` |

---

## 9. File Change Manifest

| File | Change type | Notes |
|:---|:---|:---|
| `services/bank-gateway-service/src/ipayment-rail.ts` | Modified | Add `pullFundsNPG`, `initiateIPSConnect`, `pullFundsIPS`, `payViaNPGSettlement` |
| `services/bank-gateway-service/src/ethswitch-gateway.ts` | Modified | Implement above methods (sandbox + HTTP) |
| `services/bank-gateway-service/src/npg-card-tokenizer.ts` | **New** | PAN/CVV tokenization, never persists raw card data |
| `services/bank-gateway-service/src/main.ts` | Modified | Add IPS webhook endpoint `POST /api/v1/ips/webhook` |
| `services/user-service/src/main.ts` | Modified | Add pull-funds, connect-account, connect/callback endpoints |
| `services/user-service/src/connected-account.ts` | **New** | IPS ConnectedAccount domain entity |
| `services/user-service/src/pull-request.ts` | **New** | Shared PullRequest domain entity |
| `services/ledger-service/src/main.ts` | Modified | Add payer-credit endpoint + balance query + PAYER account type |
| `services/payment-service/src/main.ts` | Modified | Add `paymentSource: PAYER_BALANCE` path with 2 guards |
| `services/bank-gateway-service/src/npg-card-pull.test.ts` | **New** | NPG card pull tests |
| `services/bank-gateway-service/src/ips-connect-pull.test.ts` | **New** | IPS connect + pull + webhook tests |
| `services/user-service/src/pull-funds.test.ts` | **New** | Pull API tests (both routes) |
| `services/user-service/src/connect-account.test.ts` | **New** | IPS connect flow tests |
| `services/ledger-service/src/payer-ledger.test.ts` | **New** | Payer ledger tests |
| `services/payment-service/src/payer-balance-payment.test.ts` | **New** | Guard 1 + Guard 2 + settlement tests |

---

## 10. Verification Commands

```bash
# Full build
npm run build --workspaces --if-present

# All tests (must maintain 91/91 baseline + new suites)
npm test --workspaces --if-present

# E2E lifecycle
npm run test:e2e

# Target new suites only
npx jest --testPathPattern="npg-card-pull|ips-connect|pull-funds|connect-account|payer-ledger|payer-balance-payment" --verbose
```

**Pass criteria:** All existing 91 tests continue passing. New test suites all green.

---

## 11. Open Questions (Resolved by Clarification)

| # | Question | Resolution |
|:---|:---|:---|
| **Q1** | What is the NPG route? | ✅ **ATM card PAN + CVV** — card network pull via EthSwitch NPG. Independent of IPS. |
| **Q2** | What is the IPS route? | ✅ **Digital account connect** — KYC pack → bank auth → redirect → authorization → account-to-account pull. |
| **Q3** | Are they the same route? | ✅ **No** — they are two independent routes sharing only the downstream payer ledger and payment settlement. |
| **Q4** | Is NPG pull synchronous or webhook? | Assumed synchronous (EthSwitch responds with `LOCK_OK`). IPS pull is async via webhook. **Confirm before Step 2 implementation.** |
| **Q5** | Should `connectionToken` expire? | Recommend yes — add `EXPIRED` state; re-auth flow to be designed in Phase B. |
| **Q6** | Currency scope? | ETB only for Phase 1. `PAYER_BALANCE` account is ETB-denominated. |
| **Q7** | Daily pull limits? | Reuse existing `PaymentLimit` domain object. EthSwitch enforces its own limits as a secondary guard. |

---

## 12. Audit Scope (for context-free `/audit` after implementation)

**Invariants under test:** INV-1, INV-2, INV-3, INV-4, INV-6  
**Key assertions to verify:**
- PAN/CVV never appear in logs, DB, or persisted state.
- `PAYER_BALANCE` can only be credited with a valid EthSwitch authority JWT.
- Every payer-credit and payer-debit posting is balanced (ΣD = ΣC ≠ 0).
- Payment from `PAYER_BALANCE` requires a valid signed QR token (INV-4).
- Payment destination must be an authorized `MerchantAccount` (INV-2).
- Duplicate `pullRef` or `paymentRef` is rejected (Guard 2 + idempotency).
- Insufficient balance is rejected before dispatch to EthSwitch (Guard 1).
