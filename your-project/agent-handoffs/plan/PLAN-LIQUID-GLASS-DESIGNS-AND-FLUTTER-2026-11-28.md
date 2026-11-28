# Development Plan: Liquid Glass Design Upgrade & Flutter Implementation

**Plan ID:** `PLAN-LIQUID-GLASS-DESIGNS-AND-FLUTTER-2026-11-28`  
**Date:** 2026-11-28  
**Status:** `IN_PROGRESS`  
**Target Services / Modules:** `designs/*.dc.html`, `mobile/finsync_mobile/`  
**Governing Invariants:** `INV-1`, `INV-2`, `INV-3`, `INV-4`, `INV-5`, `INV-7`

---

## 1. Objective & Requirements
1. Upgrade all 39 Design Canvas boards in `designs/*.dc.html` with Apple/iOS-inspired **Liquid Glass** visual fidelity:
   - Multi-layer translucent specular glass (`backdrop-filter: blur(28px) saturate(180%)`), luminous hairline top/inner highlights (`inset 0 1px 0 rgba(255,255,255,0.38)`), dynamic ambient mesh gradients, fluid pill-shaped controls, and crisp typographic hierarchy while preserving FinSync's EthSwitch Navy (`#0A0E1F`–`#171E3D`) & EthSwitch Orange (`#F27421`) palette.
2. Implement the full multi-role Liquid Glass UI in `mobile/finsync_mobile/`:
   - Reusable `LiquidGlassCard`, `LiquidGlassPill`, `LiquidGlassBottomNav`, and `EthSwitchBackground` widgets in `lib/core/theme/`.
   - Rich, interactive Flutter screens aligned with `designs/*.dc.html` across all 4 navigation tabs (`Payer`, `Cashier Till`, `Courier`, `Rails`) plus role-aligned sub-flows (Home/Wallet, Market/Catalog, Orders/Escrow, Merchant Overview/Limits/Tax, Cashier Till, Courier Box/Handover) wired to `ApiClient` and `AsymmetricQRVerifier`.

## 2. Pre-Development Audit Check
- Checked [master-audit.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/master-audit.md): `SO-TODO-007` is `CLOSED` (`AUDIT-V21-VERIFY-SIGN-OFF-2026-11-28`).
- No open findings block `designs/` or `mobile/finsync_mobile/`.

## 3. Invariant Constraints & Guardrails
- **INV-1:** Balance & bank-link views clearly display bank-locked custody (`CBE`, `Awash`, etc.) and never fabricate local balances on API failure.
- **INV-2 / INV-3:** Cashier Till sends `itemId` and `quantity` only (no client-side price overrides) and routes to authorized `MerchantAccount` destinations.
- **INV-4:** Payer QR Checkout requires cached NIST P-256 `AsymmetricQRVerifier` verification before submitting `/pay`.
- **INV-7:** Courier Escrow Handover enforces `<= 100m` GPS proximity and customer visual approval gate before settlement.

## 4. Implementation Steps
1. Inspect `designs/*.dc.html` shared CSS classes and structure; upgrade all 39 boards to Liquid Glass styling.
2. Build Liquid Glass theme & reusable glassmorphism/specular widgets in `mobile/finsync_mobile/lib/core/theme/`.
3. Implement the upgraded Payer, Cashier Till, Courier, and Rails/Merchant screens in `mobile/finsync_mobile/lib/features/` and `lib/main.dart`, preserving `widget_test.dart` expectations (`FinSync`, `on EthSwitch`, `Payer`, `Cashier Till`, `Courier`, `Rails`).
4. Verify with `flutter analyze` and `flutter test`, update `plan/INDEX.md`, `reports/INDEX.md` (`TODO_AUDIT`), and mirror `agent-handoffs/` to `your-project/`.
