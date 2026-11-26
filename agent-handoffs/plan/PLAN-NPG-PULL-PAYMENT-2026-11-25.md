# Development Plan: Dual Payment Pull Routes — NPG (Card) & IPS (Digital Account)

**Plan ID:** `PLAN-NPG-PULL-PAYMENT-2026-11-25`  
**Date:** 2026-11-25  
**Revised:** 2026-11-25 v4 — Correct prepaid balance model  
**Status:** `COMPLETED`  
**Author:** Principal Architect + Staff Engineer (Antigravity)  
**Target Services:**  
- `user-service` (:3001) — Pull-fund endpoints, IPS account connect, NPG card tokenization  
- `bank-gateway-service` (:3002) — NPG card rail + IPS digital rail; payment push to EthSwitch  
- `ledger-service` (:3005) — Payer spendable balance (double-entry, EthSwitch-authority-gated)  
- `payment-service` (:3003) — Payment push dispatch with two over-payment guards  

**Governing Invariants:** INV-1, INV-2, INV-3, INV-4, INV-6  

---

## 1. The Core Model — Prepaid Spending Balance

> [!IMPORTANT]
> The money ACTUALLY moves from the user's bank into EthSwitch's settlement account on pull. FinSync records the resulting spendable balance. FinSync never holds money itself — funds sit at EthSwitch's settlement account (which is held at a participating bank, satisfying INV-1).

```
PULL (top-up):
  User's bank ──X ETB──► EthSwitch settlement account (at bank)
  FinSync ledger: PAYER_BALANCE += X ETB

PAYMENT (spend):
  FinSync → EthSwitch: "pay Y ETB to merchant account"
  EthSwitch validates → queues settlement
  FinSync ledger: PAYER_BALANCE -= Y ETB

SETTLEMENT (T+1 or batch):
  EthSwitch → Merchant's bank: actual Y ETB transferred
  (EthSwitch manages this; FinSync is notified for reconciliation)

REPLENISHMENT:
  When PAYER_BALANCE runs low → user pulls more from bank → cycle repeats
```

### Custody chain (INV-1 compliant)

```
 User's bank          EthSwitch settlement acct      Merchant's bank
 (holds user funds)   (at a participating bank)      (receives payment)
       │                        │                           │
  Pull:│──────── X ETB ────────►│                           │
       │                        │  FinSync records balance  │
       │                        │                           │
  Pay: │                        │──────── Y ETB ───────────►│ (T+1 settle)
       │                        │  FinSync records debit    │
```

**FinSync never holds money.** `PAYER_BALANCE` in `ledger-service` is a real, spendable balance that mirrors funds sitting at EthSwitch's settlement account — not a lock or a promise.

---

## 2. Delivery Escrow — App-State Only (Separate Feature, No Changes)

> [!NOTE]
> Delivery balance hold is purely an app-layer state machine. No money moves, no bank or EthSwitch contact occurs at order time.

| Event | What happens |
|:---|:---|
| User places delivery order | App sets `PaymentRequest.state = WAITING_DELIVERY`. Internal state only. |
| Waiting | `PAYER_BALANCE` is **not debited yet**. No EthSwitch call. |
| User scans delivery QR | App dispatches the payment push to EthSwitch for the first time. `PAYER_BALANCE` debited. |
| 24-hour timeout | Business policy fires: auto-confirm or void. Payment push sent or cancelled. |

**`delivery-service` requires zero changes from this plan.**

---

## 3. Route Architecture

Two independent fund-pull routes feed the same `PAYER_BALANCE`:

```
┌────────────────────────────────────────────────────────────────────────────┐
│                             FinSync Platform                               │
│                                                                            │
│  ┌──────────────────────────────┐    ┌──────────────────────────────────┐  │
│  │  ROUTE A — NPG (Card)        │    │  ROUTE B — IPS (Digital Account) │  │
│  │                              │    │                                  │  │
│  │  User enters ATM card        │    │  One-time: Bank Account Connect  │  │
│  │  PAN + CVV                   │    │  KYC Pack → Bank auth            │  │
│  │                              │    │  → Redirect → connectionToken    │  │
│  │  EthSwitch NPG card network  │    │                                  │  │
│  │  debits issuing bank         │    │  EthSwitch IPS debits linked     │  │
│  │  funds → settlement acct     │    │  bank acct → settlement acct     │  │
│  └──────────────┬───────────────┘    └──────────────────┬───────────────┘  │
│                 │                                        │                  │
│                 └────────────────────┬───────────────────┘                  │
│                                      ▼                                      │
│            EthSwitch confirms fund receipt → notifies FinSync               │
│            ledger-service: PAYER_BALANCE += pulled amount                   │
│            (double-entry, EthSwitch authority JWT required)                 │
│                                      │                                      │
│                                      │  User pays merchant                  │
│                                      ▼                                      │
│            FinSync checks PAYER_BALANCE ≥ amount  [Guard 1]                 │
│            FinSync sends payment push to EthSwitch  [Guard 2: nonce]        │
│            EthSwitch validates → queues to merchant's bank                  │
│            ledger-service: PAYER_BALANCE -= amount                          │
│                                      │                                      │
│                                      ▼  T+1 / batch settlement              │
│            EthSwitch → Merchant bank: actual fund transfer                  │
│            FinSync records settlement reconciliation                        │
└────────────────────────────────────────────────────────────────────────────┘
```

---

## 4. Pre-Development Audit Check

| Finding ID | Subsystem | Status | Relevance |
|:---|:---|:---|:---|
| AUD-PLAT-006 | INV-1 (bank rail) | PARTIAL | Real `IPaymentRail.lockFunds()` path was never exercised for fund pull. This plan adds the actual pull rail call. Finding partially resolved. |
| AUD-PLAT-001 | INV-5 (cashier auth) | PARTIAL | All new payer endpoints will add bearer token gate. |
| AUD-JAVA-001..003 | Java backend | OPEN | Out of scope. |

---

## 5. Invariant Constraints

| Invariant | How it applies |
|:---|:---|
| **INV-1 — National Custody** | On pull: money moves to EthSwitch's settlement account (held at a participating bank). FinSync holds zero funds. `PAYER_BALANCE` mirrors the settlement account balance for this user. |
| **INV-2 — Beneficiary Lockdown** | Payment pushes go only to authorized `MerchantAccount` destinations. Payer cannot direct to arbitrary accounts. |
| **INV-3 — Authority of Price** | Pull amounts are user-requested top-ups. Payment amounts resolve exclusively from the inventory catalog (`IPriceSource`). |
| **INV-4 — Asymmetric QR** | Every payment dispatch requires a valid signed QR token at payment-service boundary. |
| **INV-6 — Double-Entry Balance** | Pull: `DR ETHSWITCH_FLOAT / CR PAYER_BALANCE`. Payment: `DR PAYER_BALANCE / CR MERCHANT_PAYABLE`. Settlement: `DR MERCHANT_PAYABLE / CR ETHSWITCH_SETTLEMENT`. ΣD = ΣC ≠ 0 at all times. |

---

## 6. Detailed Sequence Flows

### 6.1 — ROUTE A: NPG Card Pull (Synchronous)

User enters ATM card PAN + CVV. Money moves from card/bank to EthSwitch settlement account in real time.

```
User App     user-service     bank-gateway-service    EthSwitch NPG    Issuing Bank
   │               │                  │                    │                │
   │  POST /users/:id/pull-funds ─────►│                    │                │
   │  { route:"NPG", pan, cvv,        │                    │                │
   │    expiry, amount,               │                    │                │
   │    idempotencyKey }              │                    │                │
   │               ├─ Validate bearer token                 │                │
   │               ├─ Validate idempotencyKey (Redis)        │                │
   │               ├─ NPGCardTokenizer.tokenize(pan,cvv)    │                │
   │               │  POST /npg/tokenize ───────────────────►│                │
   │               │  ◄─ npgCardToken   [PAN/CVV discarded] │                │
   │               ├─ pullFundsNPG(npgCardToken, amount) ───►│                │
   │               │                  │                    ├─ debit card ───►│
   │               │                  │                    │◄─ approved ─────│
   │               │                  │  Money now in      │                │
   │               │                  │  EthSwitch         │                │
   │               │                  │  settlement acct   │                │
   │               │                  │◄─ { pullRef,       │                │
   │               │                  │    status:"OK",    │                │
   │               │                  │    amount }        │                │
   │               ├─ POST /ledger/payer-credit             │                │
   │               │  { userId, pullRef, amount,            │                │
   │               │    route:"NPG", ethswitchAuthorityJWT }│                │
   │               │  Verify JWT → DR ETHSWITCH_FLOAT       │                │
   │               │               CR PAYER_BALANCE         │                │
   │◄─ { pullRef, newBalance }     │                        │                │
```

---

### 6.2 — ROUTE B: IPS Account Connect (One-Time Setup)

```
User App     user-service     bank-gateway-service    EthSwitch IPS    User's Bank
   │               │                  │                    │                │
   │  POST /users/:id/connect-account ►│                    │                │
   │  { bankCode, accountRef }        │                    │                │
   │               ├─ issueKYCPack → signed JWT             │                │
   │               ├─ initiateIPSConnect(kycJWT) ──────────►│                │
   │               │                  │                    ├─ KYC pack ────►│
   │               │                  │                    │◄─ auth request  │
   │               │                  │◄─ { sessionId,     │                │
   │               │                  │    redirectUrl }   │                │
   │◄─ { redirectUrl, linkedAccountId }│                    │                │
   │                                                       │                │
   │  [User opens redirectUrl → authenticates at bank]     │                │
   │                                                       │◄── user auth ──│
   │                                                       │── AUTHORIZED ─►│
   │  POST /connect/callback ──────────►│                   │                │
   │  { sessionId, status:"AUTHORIZED", │                   │                │
   │    connectionToken }              │                    │                │
   │               ├─ Encrypt connectionToken (AES-256-GCM) │                │
   │               ├─ ConnectedAccount.status = AUTHORIZED  │                │
   │◄─ { linkedAccountId, status }     │                    │                │
```

---

### 6.3 — ROUTE B: IPS Fund Pull (Recurring)

Money moves from linked bank account to EthSwitch settlement account. Async confirmation via webhook.

```
User App     user-service     bank-gateway-service    EthSwitch IPS    User's Bank
   │               │                  │                    │                │
   │  POST /users/:id/pull-funds ─────►│                    │                │
   │  { route:"IPS", linkedAccountId, │                    │                │
   │    amount, idempotencyKey }       │                    │                │
   │               ├─ Validate bearer token                 │                │
   │               ├─ Validate account AUTHORIZED           │                │
   │               ├─ Validate idempotencyKey (Redis)        │                │
   │               ├─ pullFundsIPS(connectionToken, amount) ►│                │
   │               │                  │                    ├─ debit acct ──►│
   │               │                  │                    │  Money moves to │
   │               │                  │                    │  EthSwitch      │
   │               │                  │                    │  settlement     │
   │               │                  │◄─ { pullRef,       │                │
   │               │                  │    status:         │                │
   │               │                  │    "PENDING" }     │                │
   │◄─ { pullRef, status:"PENDING" }  │                    │                │
   │                                                                        │
   │  [Async: EthSwitch sends webhook once bank confirms debit]             │
   │                                                                        │
   │               │  POST /ips/webhook ────────────────────────────────────│
   │               │  X-EthSwitch-Signature: <HMAC-SHA256> │                │
   │               │  { pullRef, status:"SUCCESS",          │                │
   │               │    amount, userId }                   │                │
   │               ├─ Verify HMAC-SHA256 signature          │                │
   │               ├─ Check Redis: pullRef seen? (idempotent)│               │
   │               ├─ POST /ledger/payer-credit             │                │
   │               │  DR ETHSWITCH_FLOAT  amount            │                │
   │               │  CR PAYER_BALANCE    amount            │                │
   │               ├─ Mark pullRef in Redis (TTL 48h)       │                │
   │  [App notified of new balance via push/poll]           │                │
```

---

### 6.4 — Payment Push to Merchant (Both Routes)

User pays merchant. `PAYER_BALANCE` is debited. EthSwitch queues the merchant bank transfer.

```
User App    payment-service    ledger-service    bank-gateway-service    EthSwitch
   │               │                 │                   │                   │
   │  POST /pay ──►│                 │                   │                   │
   │  { qrToken,   │                 │                   │                   │
   │    amount,    │                 │                   │                   │
   │    source:    │                 │                   │                   │
   │    "WALLET" } │                 │                   │                   │
   │               ├─ Validate QR token (INV-4)           │                   │
   │               ├─ Resolve price from catalog (INV-3)  │                   │
   │               ├─ GET /payer/:userId/balance ─────────►│                   │
   │               │◄─ { balance }                        │                   │
   │               │                                      │                   │
   │               │  [Guard 1: balance ≥ amount? If NO → 400]               │
   │               │                                      │                   │
   │               ├─ Validate destination = authorized MerchantAccount (INV-2)
   │               │                                      │                   │
   │               ├─ paymentPush(payerWalletRef,          │                   │
   │               │     merchantSettlementAccountId,      │                   │
   │               │     amount, paymentRef) ─────────────►│                   │
   │               │                 │                   │                   │
   │               │                 │  [Guard 2: EthSwitch checks nonce]    │
   │               │                 │                   │  Validates amount  │
   │               │                 │                   │  vs EthSwitch      │
   │               │                 │                   │  settlement pool   │
   │               │                 │                   │◄─ { ok, railRef } │
   │               │                 │                   │                   │
   │               ├─ POST /ledger/postings (payer wallet) │                   │
   │               │  DR PAYER_BALANCE        amount      │                   │
   │               │  CR MERCHANT_PAYABLE     amount      │                   │
   │               │  [Atomic, balanced, idempotent]       │                   │
   │◄─ { ok, paymentRef, railRef }   │                   │                   │
```

---

### 6.5 — T+1 Settlement (EthSwitch → Merchant Bank)

EthSwitch batches and settles to merchant destination banks. FinSync records reconciliation.

```
                    EthSwitch                ledger-service
                        │                         │
  [End of day / T+1]    │                         │
  EthSwitch transfers ──►─────────────────────────►│
  actual ETB to         │  POST /ledger/settlement-notify
  merchant banks        │  { merchantId, amount, railRef, settlementDate }
                        │                         │
                        │  DR MERCHANT_PAYABLE    amount
                        │  CR ETHSWITCH_SETTLEMENT amount
                        │  [Closes the payment cycle, balanced]
```

---

### 6.6 — Balance Runs Low → User Tops Up Again

No special flow needed. User simply calls `POST /pull-funds` again (NPG or IPS). `PAYER_BALANCE` increases. No "subscription" or auto-top-up in Phase 1.

---

## 7. Double-Entry Ledger Chart of Accounts (Payer Wallet)

| Account | Type | Increases when | Decreases when |
|:---|:---|:---|:---|
| `ETHSWITCH_FLOAT` | Asset (DR normal) | Pull succeeds — funds arrived at EthSwitch settlement | Settlement paid out to merchant |
| `PAYER_BALANCE` | Liability to payer (CR normal) | Pull credited — user has spendable balance | User pays merchant |
| `MERCHANT_PAYABLE` | Liability (CR normal) | User pays merchant — FinSync owes merchant | T+1 settlement sent to merchant bank |
| `ETHSWITCH_SETTLEMENT` | Contra (DR normal) | T+1 EthSwitch settles to merchant bank | — |

**Every posting: ΣDebits = ΣCredits ≠ 0 (INV-6).**

```
Pull (X ETB):
  DR  ETHSWITCH_FLOAT     X     ← funds arrived at EthSwitch
  CR  PAYER_BALANCE       X     ← user can spend X

Payment (Y ETB):
  DR  PAYER_BALANCE       Y     ← user spent Y
  CR  MERCHANT_PAYABLE    Y     ← FinSync owes merchant Y

T+1 Settlement (Y ETB):
  DR  MERCHANT_PAYABLE    Y     ← obligation discharged
  CR  ETHSWITCH_SETTLEMENT Y    ← EthSwitch sent to merchant bank
```

---

## 8. Implementation Steps

### Step 1 — Extend `IPaymentRail` interface
**File:** `services/bank-gateway-service/src/ipayment-rail.ts`

```typescript
// ROUTE A — NPG card pull (synchronous debit from card)
pullFundsNPG(
  npgCardToken: string,
  amount: number,
  idempotencyKey: string
): Promise<{ pullRef: string; status: "OK" | "FAILED"; amount: number; reason?: string }>;

// ROUTE B — IPS account connect (one-time, returns redirect URL)
initiateIPSConnect(
  userId: string,
  bankCode: string,
  kycPackJWT: string
): Promise<{ sessionId: string; redirectUrl: string }>;

// ROUTE B — IPS fund pull (async, webhook delivers confirmation)
pullFundsIPS(
  connectionToken: string,
  amount: number,
  idempotencyKey: string
): Promise<{ pullRef: string; status: "PENDING" | "FAILED"; reason?: string }>;

// Payment push — FinSync instructs EthSwitch to route to merchant
paymentPush(
  payerWalletRef: string,
  merchantSettlementAccountId: string,
  amount: number,
  paymentRef: string
): Promise<RailResult>;

// Settlement notification — EthSwitch confirms T+1 transfer
notifySettlement(
  merchantId: string,
  amount: number,
  railRef: string,
  settlementDate: string
): Promise<void>;
```

### Step 2 — NPG Card Tokenizer
**File (new):** `services/bank-gateway-service/src/npg-card-tokenizer.ts`

- Accepts PAN + CVV + expiry.
- Calls EthSwitch NPG `/tokenize` endpoint → receives opaque `npgCardToken`.
- **Raw PAN + CVV are cleared from memory immediately after tokenization. Never stored, never logged.**
- Sandbox mode: returns `npg-token-${uuid}`.

### Step 3 — Implement NPG pull in `EthSwitchGateway`
**File:** `services/bank-gateway-service/src/ethswitch-gateway.ts`

- Sandbox: maintains `walletBalances` map per userId. Simulates card debit and returns `pullRef` synchronously.
- HTTP: `POST https://npg.ethswitch.et/card/pull` → `{ pullRef, status, amount }`.

### Step 4 — Implement IPS connect + pull in `EthSwitchGateway`
**File:** `services/bank-gateway-service/src/ethswitch-gateway.ts`

- `initiateIPSConnect()`: sandbox → `{ sessionId, redirectUrl }`; HTTP → `POST https://ips.ethswitch.et/connect/initiate`.
- `pullFundsIPS()`: sandbox → stores pending pull, later webhook-able; HTTP → `POST https://ips.ethswitch.et/pull`.
- `paymentPush()`: HTTP → `POST https://npg.ethswitch.et/transfers/push`.
- `notifySettlement()`: webhook receiver — settlement confirmation posted to ledger.

### Step 5 — IPS Webhook Endpoint in `bank-gateway-service`
**File:** `services/bank-gateway-service/src/main.ts`

```
POST /api/v1/ips/webhook
  Headers: X-EthSwitch-Signature: <HMAC-SHA256>
  Body: { pullRef, status:"SUCCESS", amount, userId }

  1. Verify HMAC-SHA256 (EthSwitch shared secret) → 403 on fail
  2. Check Redis: pullRef already processed? → 200 idempotent
  3. Mark pullRef in Redis (TTL 48h)
  4. POST /ledger/payer-credit { pullRef, amount, userId, route:"IPS", ethswitchJWT }
  5. Return 200

POST /api/v1/settlement/webhook    (T+1 settlement notification from EthSwitch)
  Headers: X-EthSwitch-Signature: <HMAC-SHA256>
  Body: { merchantId, amount, railRef, settlementDate }

  1. Verify HMAC-SHA256
  2. POST /ledger/settlement-notify { merchantId, amount, railRef, settlementDate }
  3. Return 200
```

### Step 6 — Pull Funds + Connect Account APIs in `user-service`
**File:** `services/user-service/src/main.ts`

```
POST /api/v1/users/:userId/pull-funds
  Auth: Bearer <JWT>
  Body (NPG): { route:"NPG", pan, cvv, expiry, amount, idempotencyKey }
  Body (IPS): { route:"IPS", linkedAccountId, amount, idempotencyKey }

  NPG path:
    1. Validate bearer token
    2. Check idempotencyKey in Redis
    3. NPGCardTokenizer.tokenize(pan, cvv, expiry) → npgCardToken [raw discarded]
    4. bank-gateway-service.pullFundsNPG(npgCardToken, amount, idempotencyKey)
    5. On "OK": POST /ledger/payer-credit (synchronous)
    ← { pullRef, status:"CREDITED", newBalance }

  IPS path:
    1. Validate bearer token
    2. Validate linkedAccount AUTHORIZED
    3. Check idempotencyKey in Redis
    4. bank-gateway-service.pullFundsIPS(connectionToken, amount, idempotencyKey)
    ← { pullRef, status:"PENDING" }  [balance credited when webhook arrives]

POST /api/v1/users/:userId/connect-account
  Auth: Bearer <JWT>
  Body: { bankCode, accountRef }
  → issueKYCPack → bank-gateway-service.initiateIPSConnect()
  ← { sessionId, redirectUrl, linkedAccountId }

POST /api/v1/connect/callback
  Body: { sessionId, status:"AUTHORIZED"|"REJECTED", connectionToken }
  → Validate sessionId → encrypt token → update ConnectedAccount
  ← { linkedAccountId, status }
```

### Step 7 — Payer Wallet Ledger in `ledger-service`
**File:** `services/ledger-service/src/main.ts`

```
POST /api/v1/ledger/payer-credit
  Body: { userId, pullRef, amount, route:"NPG"|"IPS", ethswitchAuthorityJWT }
  1. Verify ethswitchAuthorityJWT (RS256, EthSwitch public key)
  2. Check DB: pullRef already posted → 409 if duplicate
  3. Post atomic double-entry:
       DR  ETHSWITCH_FLOAT    amount
       CR  PAYER_BALANCE      amount
  4. Record pullRef in pull_requests (idempotency)
  ← { entryId, userId, newBalance }

GET /api/v1/ledger/payer/:userId/balance
  ← { userId, balance, currency:"ETB" }

POST /api/v1/ledger/settlement-notify
  Body: { merchantId, amount, railRef, settlementDate }
  1. Verify ethswitchAuthorityJWT
  2. Post atomic double-entry:
       DR  MERCHANT_PAYABLE      amount
       CR  ETHSWITCH_SETTLEMENT  amount
  ← { entryId, settled: true }
```

### Step 8 — Payment-Service: Wallet Payment with Two Guards
**File:** `services/payment-service/src/main.ts`

Extend existing `/api/v1/payments/pay`:
- Accept `source: "WALLET"` to indicate pre-funded balance payment.
- **Guard 1:** `GET /ledger/payer/:userId/balance` → reject `400` if `balance < amount`.
- Validate QR token (INV-4 — existing path).
- Resolve price from catalog (INV-3 — existing path).
- Validate destination is authorized `MerchantAccount` (INV-2 — existing path).
- **Guard 2:** Check `paymentRef` nonce in Redis (single-use — existing mechanism).
- Call `bank-gateway-service.paymentPush(...)`.
- On `ok: true`: post double-entry `DR PAYER_BALANCE / CR MERCHANT_PAYABLE`.

### Step 9 — New Domain Entities

**`services/user-service/src/connected-account.ts`** (IPS)
```typescript
export enum ConnectionStatus { PENDING, AUTHORIZED, REJECTED, REVOKED }
export class ConnectedAccount {
  readonly connectionId: string;
  readonly userId: string;
  readonly linkedAccountId: string;
  readonly sessionId: string;        // IPS redirect session
  private encryptedToken: string;    // AES-256-GCM
  status: ConnectionStatus;
  readonly createdAt: Date;
  authorizedAt?: Date;
}
```

**`services/user-service/src/pull-request.ts`** (shared)
```typescript
export enum PullRoute { NPG = "NPG", IPS = "IPS" }
export enum PullStatus { PENDING, CREDITED, FAILED }
export class PullRequest {
  readonly pullRequestId: string;
  readonly userId: string;
  readonly route: PullRoute;
  readonly amount: number;           // > 0, 2 d.p.
  readonly idempotencyKey: string;
  pullRef?: string;                  // EthSwitch-issued
  status: PullStatus;
  readonly createdAt: Date;
  creditedAt?: Date;
}
```

---

## 9. Data Model

```sql
-- IPS account connect vault
CREATE TABLE connected_accounts (
  connection_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            UUID NOT NULL,
  linked_account_id  UUID NOT NULL,
  session_id         TEXT NOT NULL UNIQUE,
  encrypted_token    TEXT,                            -- AES-256-GCM, never plaintext
  status             TEXT NOT NULL DEFAULT 'PENDING',
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  authorized_at      TIMESTAMPTZ
);

-- Pull fund request registry (idempotency + audit trail)
CREATE TABLE pull_requests (
  pull_ref           TEXT PRIMARY KEY,                -- EthSwitch-issued
  user_id            UUID NOT NULL,
  route              TEXT NOT NULL CHECK (route IN ('NPG','IPS')),
  idempotency_key    TEXT NOT NULL UNIQUE,
  amount             NUMERIC(18,2) NOT NULL CHECK (amount > 0),
  status             TEXT NOT NULL DEFAULT 'PENDING',
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  credited_at        TIMESTAMPTZ
);

-- Extend ledger journal for payer wallet owner type
ALTER TYPE journal_owner_type ADD VALUE IF NOT EXISTS 'PAYER';
```

---

## 10. Security Controls

| Control | Implementation |
|:---|:---|
| **PAN/CVV never persisted** | Tokenize on entry → `npgCardToken` only. No PAN/CVV in logs, DB, or error messages at any layer. |
| **connectionToken at rest** | AES-256-GCM encryption. KMS-managed key. Never stored in plaintext. |
| **Webhook signatures** | HMAC-SHA256 with EthSwitch shared secret. Reject 403 on mismatch or missing header. |
| **ethswitchAuthorityJWT** | RS256. EthSwitch signs; FinSync verifies with published EthSwitch public key. Required to credit payer wallet. |
| **Guard 1 — Balance pre-check** | Ledger balance read before every payment dispatch. Rejects if `PAYER_BALANCE < amount`. Prevents overdraft. |
| **Guard 2 — Payment nonce** | Each `paymentRef` stored in Redis (single-use). EthSwitch independently enforces. Double protection against replay/double-spend. |
| **Pull idempotency** | Redis fast dedup on `idempotencyKey` + `pull_requests.idempotency_key` UNIQUE constraint (durable). |
| **pullRef dedup** | `pull_requests.pull_ref` PRIMARY KEY prevents double-credit from duplicate webhook delivery. |
| **Bearer token gate** | All new payer-facing endpoints: `Authorization: Bearer <JWT>` validated against `JWT_SECRET`. |

---

## 11. File Change Manifest

| File | Type | Purpose |
|:---|:---|:---|
| `services/bank-gateway-service/src/ipayment-rail.ts` | Modified | Add `pullFundsNPG`, `initiateIPSConnect`, `pullFundsIPS`, `paymentPush`, `notifySettlement` |
| `services/bank-gateway-service/src/ethswitch-gateway.ts` | Modified | Implement above (sandbox wallet balance map + HTTP modes) |
| `services/bank-gateway-service/src/npg-card-tokenizer.ts` | **New** | PAN/CVV → npgCardToken; raw card data never stored |
| `services/bank-gateway-service/src/main.ts` | Modified | Add `POST /ips/webhook`, `POST /settlement/webhook` |
| `services/user-service/src/main.ts` | Modified | Add `pull-funds`, `connect-account`, `connect/callback` endpoints |
| `services/user-service/src/connected-account.ts` | **New** | IPS ConnectedAccount domain entity |
| `services/user-service/src/pull-request.ts` | **New** | Shared PullRequest domain entity |
| `services/ledger-service/src/main.ts` | Modified | Add `payer-credit`, `balance`, `settlement-notify` endpoints + PAYER owner type |
| `services/payment-service/src/main.ts` | Modified | Add `source:"WALLET"` path with Guard 1 + Guard 2 |
| `services/bank-gateway-service/src/npg-card-pull.test.ts` | **New** | NPG tokenize, pull, idempotency, failed card |
| `services/bank-gateway-service/src/ips-connect-pull.test.ts` | **New** | IPS connect, pull, webhook HMAC, settlement webhook |
| `services/user-service/src/pull-funds.test.ts` | **New** | NPG + IPS pull API, auth gate, duplicate idempotencyKey |
| `services/user-service/src/connect-account.test.ts` | **New** | IPS connect + callback (AUTHORIZED + REJECTED) |
| `services/ledger-service/src/payer-wallet.test.ts` | **New** | Pull credit, balance, double-entry, pullRef dedup, settlement posting |
| `services/payment-service/src/wallet-payment.test.ts` | **New** | Guard 1 (overdraft rejected), Guard 2 (nonce replay rejected), successful push + settlement |

> **`delivery-service`: ZERO changes.** Delivery escrow is app-state only.

---

## 12. Verification Commands

```bash
npm run build --workspaces --if-present
npm test --workspaces --if-present       # 91/91 baseline must hold + new suites
npm run test:e2e
npx jest --testPathPattern="npg-card-pull|ips-connect|pull-funds|connect-account|payer-wallet|wallet-payment" --verbose
```

---

## 13. Architecture Decision Record

| Decision | Rationale |
|:---|:---|
| `PAYER_BALANCE` = real spendable balance | Money has actually moved to EthSwitch settlement account. This is a true wallet balance, not a pre-auth record. |
| Separate `MERCHANT_PAYABLE` account | Separates "user paid" from "merchant received". Gives FinSync clean T+1 settlement reconciliation. |
| NPG pull is synchronous; IPS pull is async | Card debits return real-time; bank A2A transfers are queued — webhook is the correct pattern. |
| `delivery-service` unchanged | Delivery hold is INV-7 app-state machine. It never contacts bank or EthSwitch at order time. Orthogonal to this feature. |
| `paymentPush()` on `IPaymentRail` | payment-service never calls EthSwitch directly. All rail calls go via bank-gateway-service DIP. |
| T+1 settlement via webhook | EthSwitch pushes settlement confirmation; FinSync closes the `MERCHANT_PAYABLE` with a balanced posting. |
