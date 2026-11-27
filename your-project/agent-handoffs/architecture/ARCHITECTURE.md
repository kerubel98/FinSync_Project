# FinSync on EthSwitch — System Architecture Document (v3.0)

**Document ID:** `ARCH-001`  
**Version:** 3.0  
**Status:** ACTIVE  
**Last Updated:** 2026-11-25  
**Change Summary:** Added NPG card pull route, IPS digital account pull route, prepaid payer wallet model, payment push flow, T+1 settlement flow. Delivery escrow model clarified as app-state only.

---

## 1. Platform Ownership & Core Principle

- **Owner / Operator:** EthSwitch — the National Payment Switch of Ethiopia.
- **Core Principle:** Banks hold the money. EthSwitch coordinates the rails. FinSync provides routing, governance, cashier controls, payer wallet management, geofenced delivery release, and double-entry bookkeeping. **FinSync never holds deposits and never acts as a custodial wallet.**

---

## 2. The Three Payment Flows

FinSync operates three distinct payment flows. These are architecturally independent and must never be confused.

---

### Flow 1 — Fund Pull (Payer Wallet Top-Up)

The user moves real money from their bank account into EthSwitch's settlement account. FinSync records the resulting spendable balance in the payer wallet ledger.

**Two independent pull routes exist:**

#### Route A — NPG (National Payment Gateway) — Card Pull

The user provides their **ATM card PAN and CVV**. This is an independent card-network debit processed through EthSwitch NPG. No bank account linking or KYC redirect is required.

```
User App          FinSync (user-service +        EthSwitch NPG        Issuing Bank
                  bank-gateway-service)
    │                      │                           │                    │
    │── pull-funds ────────►│                           │                    │
    │   route: "NPG"        │                           │                    │
    │   pan, cvv, expiry,   │                           │                    │
    │   amount              │                           │                    │
    │                       ├─ Tokenize PAN+CVV ───────►│                    │
    │                       │◄─ npgCardToken            │                    │
    │                       │  [PAN/CVV discarded]      │                    │
    │                       ├─ pullFundsNPG() ──────────►│                    │
    │                       │                           ├─ debit card ──────►│
    │                       │                           │◄─ approved ────────│
    │                       │                    Money in EthSwitch           │
    │                       │                    settlement account           │
    │                       │◄─ { pullRef, OK }  │                           │
    │                       ├─ ledger: DR ETHSWITCH_FLOAT                    │
    │                       │          CR PAYER_BALANCE                      │
    │◄─ { balance }         │                           │                    │
```

**Key properties:**
- Synchronous — EthSwitch responds in the same HTTP round-trip.
- PAN and CVV are tokenized on entry and **never stored, logged, or forwarded**.
- Ledger credit is posted immediately on `OK` response.

---

#### Route B — IPS (Instant Payment System) — Digital Account Pull

The user links their bank account to FinSync via a **one-time KYC-authorised connection**. Subsequent pulls debit the linked account directly.

**Step 1 — Account Connect (one-time):**

```
User App          FinSync (user-service +        EthSwitch IPS        User's Bank
                  bank-gateway-service)
    │                      │                           │                    │
    │── connect-account ───►│                           │                    │
    │   bankCode,           │                           │                    │
    │   accountRef          │                           │                    │
    │                       ├─ issueKYCPack()           │                    │
    │                       │  (signed JWT: hashed      │                    │
    │                       │   National ID + proofs)   │                    │
    │                       ├─ initiateIPSConnect() ────►│                    │
    │                       │                           ├─ KYC pack ────────►│
    │                       │                           │◄─ auth request ────│
    │                       │◄─ { sessionId,            │                    │
    │                       │    redirectUrl }          │                    │
    │◄─ { redirectUrl }     │                           │                    │
    │                                                                        │
    │  [User opens redirectUrl → authenticates at their bank]                │
    │                                                   │◄── user auth ──────│
    │                                                   │── AUTHORIZED ─────►│
    │── POST /connect/callback ─────────────────────────►│                    │
    │   { sessionId, status:"AUTHORIZED",               │                    │
    │     connectionToken }                             │                    │
    │                       ├─ Encrypt connectionToken (AES-256-GCM)         │
    │                       ├─ ConnectedAccount.status = AUTHORIZED          │
    │◄─ { linkedAccountId, status }                     │                    │
```

**Step 2 — Fund Pull (recurring, after account is authorized):**

```
User App          FinSync (user-service +        EthSwitch IPS        User's Bank
                  bank-gateway-service)
    │                      │                           │                    │
    │── pull-funds ────────►│                           │                    │
    │   route: "IPS"        │                           │                    │
    │   linkedAccountId,    │                           │                    │
    │   amount              │                           │                    │
    │                       ├─ Validate account AUTHORIZED                   │
    │                       ├─ pullFundsIPS() ──────────►│                    │
    │                       │                           ├─ debit account ───►│
    │                       │                           │  Money moves to    │
    │                       │                           │  EthSwitch         │
    │                       │                           │  settlement acct   │
    │                       │◄─ { pullRef, PENDING }    │                    │
    │◄─ { pullRef, PENDING }│                           │                    │
    │                                                                        │
    │  [Async: EthSwitch sends webhook when bank confirms]                   │
    │                       │◄─ POST /ips/webhook       │                    │
    │                       │   { pullRef, SUCCESS,     │                    │
    │                       │     amount, userId }      │                    │
    │                       ├─ Verify HMAC-SHA256        │                    │
    │                       ├─ ledger: DR ETHSWITCH_FLOAT                    │
    │                       │          CR PAYER_BALANCE                      │
    │  [App notified of new balance]                    │                    │
```

**Key properties:**
- Account Connect is one-time; `connectionToken` stored AES-256-GCM encrypted.
- Pull is **asynchronous** — confirmation arrives via EthSwitch webhook.
- Webhook is verified by HMAC-SHA256 before any ledger update.
- `pullRef` is idempotency-keyed in both Redis and PostgreSQL to prevent double-credit.

---

### Flow 2 — Payment Push (Payer Wallet → Merchant)

When the user pays a merchant, FinSync sends a payment push instruction to EthSwitch. EthSwitch queues the transfer to the merchant's bank. **This is the only point at which EthSwitch is asked to move money outward.**

```
User App          payment-service        ledger-service    bank-gateway-service   EthSwitch
    │                   │                      │                  │                   │
    │── POST /pay ──────►│                      │                  │                   │
    │   qrToken,         │                      │                  │                   │
    │   amount,          │                      │                  │                   │
    │   source: "WALLET" │                      │                  │                   │
    │                    │                      │                  │                   │
    │                    ├─ Validate QR token (INV-4: signed, unexpired, right merchant)│
    │                    ├─ Resolve price from catalog (INV-3)      │                   │
    │                    ├─ Validate destination = authorized        │                   │
    │                    │   MerchantAccount (INV-2)                │                   │
    │                    │                      │                  │                   │
    │                    ├─ GET /payer/:id/balance ────────────────►│                   │
    │                    │◄─ { balance }         │                  │                   │
    │                    │                                          │                   │
    │       [GUARD 1: balance ≥ amount? If NO → 400 Insufficient]  │                   │
    │                    │                                          │                   │
    │       [GUARD 2: paymentRef nonce single-use? Redis NX check] │                   │
    │                    │                                          │                   │
    │                    ├─ paymentPush() ──────────────────────────►│                   │
    │                    │                                          │  Validate nonce    │
    │                    │                                          │  Verify settlement │
    │                    │                                          │  pool coverage     │
    │                    │                                          │◄─ { ok, railRef } │
    │                    │                      │                  │                   │
    │                    ├─ POST /ledger/postings ─────────────────►│                   │
    │                    │   DR PAYER_BALANCE       amount         │                   │
    │                    │   CR MERCHANT_PAYABLE    amount         │                   │
    │◄─ { ok, paymentRef, railRef }               │                │                   │
```

**Two Over-Payment Guards (enforced on every payment dispatch):**

| Guard | Where | Mechanism |
|:---|:---|:---|
| **Guard 1 — Balance pre-check** | FinSync `ledger-service` | Reads `PAYER_BALANCE` before dispatch. Rejects if `balance < amount`. Prevents overdraft at application layer. |
| **Guard 2 — Nonce gate** | FinSync Redis + EthSwitch NPG | Each `paymentRef` is single-use. Stored in Redis with `NX` flag. EthSwitch independently rejects duplicate nonces. Double-prevents replay / double-spend. |

---

### Flow 3 — Delivery Escrow (App-State Machine Only)

> [!IMPORTANT]
> The delivery balance hold is **app-layer state only**. No money moves, no bank is contacted, and no EthSwitch request is made at order time. EthSwitch is involved only at the moment of final payment dispatch.

```
User App          payment-service                      [No bank/EthSwitch contact]
    │                   │
    │── place order ────►│
    │                    ├─ Create PaymentRequest { state: WAITING_DELIVERY }
    │                    │  [Internal state only. PAYER_BALANCE not debited.]
    │                    │
    │  ── App waits ─────────────────────────────────────────────────────────
    │                    │
    │  Option A: User scans delivery QR (courier arrives, GPS ≤ 100m, INV-7)
    │── confirm delivery ►│
    │                    ├─ Transition: WAITING_DELIVERY → CONFIRMED
    │                    ├─ NOW dispatch payment push (Flow 2 above)
    │                    │  PAYER_BALANCE debited for the first time
    │                    │
    │  Option B: 24-hour timeout fires (no confirmation received)
    │                    ├─ Business policy: auto-confirm OR void
    │                    ├─ Payment dispatched or cancelled
```

**Separation principle:** The delivery escrow state machine (INV-7) and the payer wallet (Flows 1 & 2) are orthogonal. A delivery order places an *intent* hold inside the app; the payer wallet is debited only when the intent resolves to a confirmed payment.

---

### Flow 4 — T+1 Settlement (EthSwitch → Merchant's Bank)

EthSwitch batches and settles to destination banks on a T+1 (or configured) cycle. FinSync is notified via webhook and closes the accounting cycle.

```
                    EthSwitch                ledger-service
                        │                         │
  [End of day / T+1]    │                         │
                        ├── POST /settlement/webhook ────────────►│
                        │   { merchantId, amount,                 │
                        │     railRef, settlementDate }           │
                        │   X-EthSwitch-Signature: <HMAC-SHA256> │
                        │                         │
                        │                         ├─ Verify HMAC-SHA256
                        │                         ├─ Atomic double-entry:
                        │                         │   DR MERCHANT_PAYABLE      amount
                        │                         │   CR ETHSWITCH_SETTLEMENT  amount
                        │                         ├─ [Closes accounting cycle, balanced]
                        │◄── 200 OK               │
```

---

## 3. Payer Wallet Ledger — Chart of Accounts

Every posting satisfies INV-6: **ΣDebits = ΣCredits ≠ 0** at PostgreSQL constraint level.

| Account | Normal balance | Increases when | Decreases when |
|:---|:---|:---|:---|
| `ETHSWITCH_FLOAT` | **Debit** (asset) | Pull succeeds — funds arrive at EthSwitch settlement | T+1 settlement paid out |
| `PAYER_BALANCE` | **Credit** (liability to payer) | Pull credited — user has spendable funds | User pays merchant |
| `MERCHANT_PAYABLE` | **Credit** (liability to merchant) | User pays merchant — FinSync owes merchant | T+1 settlement sent |
| `ETHSWITCH_SETTLEMENT` | **Debit** (contra) | T+1 settlement dispatched to merchant bank | — |

**Pull posting (X ETB):**
```
DR  ETHSWITCH_FLOAT     X     ← money arrived at EthSwitch settlement account
CR  PAYER_BALANCE       X     ← user can spend X ETB
```

**Payment posting (Y ETB):**
```
DR  PAYER_BALANCE       Y     ← user spent Y ETB
CR  MERCHANT_PAYABLE    Y     ← FinSync owes merchant Y ETB
```

**T+1 settlement posting (Y ETB):**
```
DR  MERCHANT_PAYABLE    Y     ← obligation discharged
CR  ETHSWITCH_SETTLEMENT Y    ← EthSwitch transferred to merchant bank
```

---

## 4. Microservices — Responsibilities & Ports

| Service | Port | Responsibilities |
|:---|:---|:---|
| `user-service` | :3001 | User registration, KYC (National ID hashing HMAC-SHA256), IPS Account Connect (`ConnectedAccount` entity), NPG card pull initiation, `PullRequest` orchestration |
| `bank-gateway-service` | :3002 | `IPaymentRail` DIP — all EthSwitch API calls go through here: NPG card pull (`pullFundsNPG`), IPS account connect (`initiateIPSConnect`), IPS fund pull (`pullFundsIPS`), payment push (`paymentPush`), IPS webhook handler, settlement webhook handler |
| `merchant-service` | :3004 | Business profile, TIN verification, registered `MerchantAccount` settlement accounts, inventory pricing (`IPriceSource`), cashier governance (`GovernancePolicy`) |
| `payment-service` | :3003 | `PaymentRequest` state machine (including `WAITING_DELIVERY`), ECDSA P-256 QR tokens (`QRTokenService`), payment push dispatch with Guard 1 + Guard 2 |
| `ledger-service` | :3005 | Immutable double-entry bookkeeping (`Journal`, `JournalEntry`), payer wallet accounts (`PAYER_BALANCE`, `ETHSWITCH_FLOAT`, `MERCHANT_PAYABLE`, `ETHSWITCH_SETTLEMENT`), merchant/cashier accounts, `ReconciliationService`, `EndOfDayClose` |
| `delivery-service` | :3006 | `DeliveryOrder` state machine (app-layer escrow only — no bank/EthSwitch contact at order time), GPS proximity validation (≤ 100m INV-7), single-use delivery QR, payment dispatch trigger on confirmation |
| `tax-gateway-service` | :3007 | `ITaxAuthority` — Ministry of Revenues (MOR) TIN verification and electronic invoice transmission |

---

## 5. `IPaymentRail` Interface — Full Contract

All EthSwitch/bank communication is mediated through this interface (`bank-gateway-service`). No other service calls EthSwitch directly.

```typescript
interface IPaymentRail {
  // Pull Routes
  pullFundsNPG(npgCardToken: string, amount: number, idempotencyKey: string)
    : Promise<{ pullRef: string; status: "OK"|"FAILED"; amount: number; reason?: string }>;

  initiateIPSConnect(userId: string, bankCode: string, kycPackJWT: string)
    : Promise<{ sessionId: string; redirectUrl: string }>;

  pullFundsIPS(connectionToken: string, amount: number, idempotencyKey: string)
    : Promise<{ pullRef: string; status: "PENDING"|"FAILED"; reason?: string }>;

  // Payment Routes
  paymentPush(payerWalletRef: string, merchantSettlementAccountId: string,
              amount: number, paymentRef: string)
    : Promise<RailResult>;

  // Legacy delivery/merchant settlement (existing)
  pay(fromAccountRef: string, toAccountId: string, amount: number, reference: string)
    : Promise<RailResult>;
  lockFunds(fromAccountRef: string, amount: number, expiresAt: Date, reference: string)
    : Promise<LockResult>;
  releaseLock(lockId: string): Promise<void>;
  settleLock(lockId: string, splits: Split[]): Promise<RailResult>;
}
```

---

## 6. The 7 Non-Negotiable Invariants — Applied to New Flows

| # | Invariant | Applies to Pull/Payment flows |
|:---|:---|:---|
| **INV-1** | **National Custody** | Pull: money moves user bank → EthSwitch settlement account (at a participating bank). FinSync holds zero funds. `PAYER_BALANCE` mirrors settlement account balance — it is not a deposit. |
| **INV-2** | **Beneficiary Lockdown** | Payment push: destination must be a registered, authorized `MerchantAccount`. Payer cannot direct funds to arbitrary accounts. |
| **INV-3** | **Authority of Price** | Pull amount = user-specified top-up (not a price). Payment amount = resolved from inventory catalog (`IPriceSource`) only. Never caller-supplied. |
| **INV-4** | **Asymmetric QR Tokens** | Every payment dispatch requires a valid ECDSA P-256 signed QR token. Including wallet-source payments. |
| **INV-5** | **Cashier Separation** | Unchanged. Cashier separation applies to merchant-side operations; payer wallet is separate domain. |
| **INV-6** | **Double-Entry Balance** | Every pull credit and payment debit posts a balanced journal entry. ΣD = ΣC ≠ 0 enforced at PostgreSQL constraint level. |
| **INV-7** | **Pre-Consumption Escrow** | Delivery: payment is NOT dispatched at order time. App holds `WAITING_DELIVERY` state. Dispatch only on GPS-verified confirmation (≤ 100m) or 24h timeout. `PAYER_BALANCE` is not debited until dispatch. |

---

## 7. Security Architecture

| Concern | Control |
|:---|:---|
| **Card data (PAN/CVV)** | Tokenized on entry at `user-service` API boundary. Raw card data never stored, never logged, never forwarded to any service layer. Single-use `npgCardToken` (EthSwitch-issued) is the only artifact retained. |
| **IPS connectionToken** | Stored AES-256-GCM encrypted. KMS-managed key. Never in plaintext at rest or in logs. |
| **EthSwitch webhooks** | HMAC-SHA256 verified on every incoming webhook (`X-EthSwitch-Signature` header). Invalid/missing signature → 403. |
| **Ledger credit authority** | Every `POST /ledger/payer-credit` requires a valid RS256 JWT signed by EthSwitch's private key. FinSync verifies with EthSwitch's published public key. No credit without EthSwitch authority. |
| **Guard 1 — Balance overdraft** | `PAYER_BALANCE` read from ledger before every payment dispatch. Amount must be ≤ balance. Rejects 400 otherwise. |
| **Guard 2 — Payment nonce** | Each `paymentRef` is single-use. Stored Redis `NX` with TTL. EthSwitch also enforces independently. Double-prevents replay and double-spend. |
| **Pull idempotency** | `idempotencyKey` deduped in Redis (fast path) + `pull_requests.idempotency_key` UNIQUE constraint (durable). `pullRef` is PRIMARY KEY — prevents double-credit from duplicate webhook delivery. |
| **QR tokens** | ECDSA P-256 signed, single-use nonce, 120s TTL, merchant-bound, payment-kind-bound (INV-4). |
| **National ID** | HMAC-SHA256 with server-side pepper (KMS-managed) at registration. Never stored in plaintext. |

---

## 8. Data Model Additions (New Pull Wallet Tables)

```sql
-- IPS account authorization vault
CREATE TABLE connected_accounts (
  connection_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            UUID NOT NULL,
  linked_account_id  UUID NOT NULL,
  session_id         TEXT NOT NULL UNIQUE,          -- IPS redirect session
  encrypted_token    TEXT,                          -- AES-256-GCM, KMS key
  status             TEXT NOT NULL DEFAULT 'PENDING',
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  authorized_at      TIMESTAMPTZ
);

-- Pull request registry (idempotency + audit trail for both routes)
CREATE TABLE pull_requests (
  pull_ref           TEXT PRIMARY KEY,              -- EthSwitch-issued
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

## 9. Service Communication Map

```
Mobile App
    │
    ├─► user-service (:3001)
    │       ├─► bank-gateway-service (:3002) ──► EthSwitch NPG / IPS
    │       └─► ledger-service (:3005)
    │
    ├─► payment-service (:3003)
    │       ├─► ledger-service (:3005)      [balance check + debit posting]
    │       ├─► merchant-service (:3004)    [price resolution + merchant validation]
    │       └─► bank-gateway-service (:3002) ──► EthSwitch NPG [payment push]
    │
    ├─► merchant-service (:3004)
    │       └─► tax-gateway-service (:3007)
    │
    └─► delivery-service (:3006)
            └─► payment-service (:3003)     [dispatch payment on delivery confirm]

EthSwitch (inbound webhooks)
    └─► bank-gateway-service (:3002)
            ├─► ledger-service (:3005)      [payer-credit on IPS pull confirmation]
            └─► ledger-service (:3005)      [settlement-notify on T+1 close]
```

---

## 10. Delivery Escrow — Clarification (INV-7)

The delivery balance lock is **entirely within the app's state machine**. There is no bank-level fund hold, no EthSwitch lock, and no money movement at order time.

| Phase | Actor | Action | Money movement? |
|:---|:---|:---|:---|
| Order placed | `payment-service` | `PaymentRequest.state = WAITING_DELIVERY` | ❌ None |
| Delivery in transit | App | Displays "awaiting delivery" | ❌ None |
| User scans QR (GPS ≤ 100m) | `delivery-service` | Validates GPS + identity; triggers payment | ✅ Now — debit `PAYER_BALANCE` |
| 24h timeout, no scan | `payment-service` scheduler | Auto-confirm or void per policy | ✅ Debit or void |

The GPS proximity check (≤ 100m) and recipient identity verification are **preconditions for triggering the payment dispatch**, not for holding funds. This is the correct interpretation of INV-7.
