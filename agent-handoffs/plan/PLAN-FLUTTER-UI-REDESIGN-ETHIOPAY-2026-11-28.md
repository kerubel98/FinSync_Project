# Development Plan: Flutter UI Glassmorphism & EthioPay Theme Redesign

**Plan ID:** `PLAN-FLUTTER-UI-REDESIGN-ETHIOPAY-2026-11-28`  
**Date:** 2026-11-28  
**Status:** `IN_PROGRESS`  
**Target Scope:** `mobile/finsync_mobile/lib/` (Flutter Mobile Client Theme & 39 HTML Screen Integration)  
**Governing Invariants:** `INV-1` (National Custody), `INV-2` (Beneficiary Lockdown), `INV-3` (Price Authority), `INV-4` (Asymmetric QR Tokens), `INV-5` (Cashier Separation), `INV-7` (Pre-Consumption Escrow & Visual Approval Gate)  

---

## 1. Objective & Requirements

Transition the Flutter cross-platform mobile app UI (`finsync_mobile`) to match the **EthioPay Glassmorphism Design System** defined in the 39 `designs/*.dc.html` screens:
1. **Design System & Theme Engine (`FinSyncTheme`):**
   - Palette: Primary `#F27421` (EthioPay Orange), Background Radial Gradient (`#171E3D` $\rightarrow$ `#0F142A` $\rightarrow$ `#0A0E1F`).
   - Reusable Glass Container Widget (`GlassCard`): `rgba(255, 255, 255, 0.12)` background, `1px solid rgba(255, 255, 255, 0.24)` border, `BackdropFilter` blur 18px.
   - Typography: Google Font `Poppins`.
   - Badges: Success `.ok` (`rgba(255,255,255,0.16)`), Warning `.wn` (`rgba(242,116,33,0.22)`).
2. **Payer Flow Screen Updates:**
   - Redesign `Home` screen: Balance ETB 1,650.00, Available/Held breakdown, Bank Lock indicator (CBE •••• 6789), Linked Banks list, Recent Money Movement.
   - Implement `PullFundsScreen` (Add Money / Bank Lock confirmation), `ConnectBankScreen` (Bank connection request), and `MarketScreen` (Item catalog & search).
3. **Cashier / Till Flow Updates:**
   - Redesign `CashierScreen`: Dynamic QR generation, item selector, floating total, cart approval, and `DayCloseScreen` (EOD Till Reconciliation).
4. **Courier / Delivery Flow Updates:**
   - Redesign `CourierScreen`: `CourierBox` (assigned orders, drop-off address masking), `PickupQR` (pickup code), `Handover` (delivery handover QR), and `Approve` (Customer Visual Inspection Modal).
5. **Merchant & Books Flow Updates:**
   - Implement `MerchantStart`, `MerchantTin`, `Inventory`, `MerchantSales`, and `AuditLog` screens.

---

## 2. Pre-Development Audit Check

- **Master Ledger Status:** Inspected [`agent-handoffs/audit/master-audit.md`](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/master-audit.md).
- **Subsystem Correlation:**
  - `AUD-MOB-001..003`: Flutter screens must pass strict null checks and bind to backend REST APIs (:3001-:3010).

---

## 3. Implementation Steps

### Step 1: Design System Core Components (`mobile/finsync_mobile/lib/core/theme/`)
- Upgrade `FinSyncTheme`: Add radial background decoration, EthioPay orange primary color, card glassmorphism style.
- Create `GlassCard` widget wrapping `ClipRRect`, `BackdropFilter`, and `BoxDecoration`.
- Create `StatusChip` widget for `.ok` and `.wn` status indicators.

### Step 2: Redesign Core Payer Screens (`lib/features/payer/`)
- Update `PayerScreen` to render `Home.dc.html` layout (Balance summary card, linked bank accounts, transactions).
- Add `PullFundsModal` for bank top-up lock.
- Add `ApproveDeliveryModal` for customer visual inspection approval (`INV-7`).

### Step 3: Redesign Cashier Till Screens (`lib/features/cashier/`)
- Update `CashierScreen` to render `Cashier.dc.html` layout (Cart builder, dynamic QR code card, opening float count).
- Add `DayCloseModal` for cashier EOD till reconciliation.

### Step 4: Redesign Courier & Delivery Screens (`lib/features/courier/`)
- Update `CourierScreen` to render `CourierBox.dc.html` layout (Active delivery card, masked address indicator, navigation button).
- Add `HandoverModal` for handover QR code presentation & scanning.

---

## 4. Verification Commands

```bash
cd mobile/finsync_mobile
flutter test
```

Expected Outcome: All 19 Flutter unit & integration tests pass with updated glassmorphism widgets.
