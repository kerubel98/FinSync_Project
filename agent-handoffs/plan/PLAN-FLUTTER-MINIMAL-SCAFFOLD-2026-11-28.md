# Development Plan: Fresh Minimal Flutter Scaffold

**Plan ID:** `PLAN-FLUTTER-MINIMAL-SCAFFOLD-2026-11-28`  
**Date:** 2026-11-28  
**Status:** `IN_PROGRESS`  
**Target Scope:** `mobile/finsync_mobile/lib/` (Clean Flutter App Scaffold)  
**Governing Invariants:** `INV-1` through `INV-7`  

---

## 1. Objective & Requirements

Clean out previous UI screen implementations and replace them with a fresh, minimal, modular Flutter application scaffold (`finsync_mobile`):
1. **Clean Theme & Entry Point:** Minimal, modern `FinSyncTheme` and `main.dart`.
2. **Preserved Core Cryptographic & Network Layer:**
   - `ApiClient` for REST backend interaction (:3001-:3010).
   - `AsymmetricQRVerifier` for offline NIST P-256 ECDSA token validation.
3. **Fresh Minimal Feature Views (`lib/features/`):**
   - `HomeScaffold`: Tabbed navigation with health indicator for all 10 microservices.
   - `PayerView`: Clean minimal payer view.
   - `CashierView`: Clean minimal cashier view.
   - `CourierView`: Clean minimal courier view.

---

## 2. Pre-Development Audit Check

- Inspect `agent-handoffs/audit/master-audit.md`.
- All Flutter integration tests must pass cleanly against the 10 Java microservices.

---

## 3. Implementation Steps

1. Clean out existing legacy screen implementations under `mobile/finsync_mobile/lib/features/`.
2. Create fresh minimal views:
   - `lib/features/home/ui/home_scaffold.dart`
   - `lib/features/payer/ui/payer_view.dart`
   - `lib/features/cashier/ui/cashier_view.dart`
   - `lib/features/courier/ui/courier_view.dart`
3. Wire clean entry point in `lib/main.dart`.
4. Rebuild web target `flutter build web --debug` and run test suite `flutter test`.

---

## 4. Verification Commands

```bash
cd mobile/finsync_mobile
flutter test
flutter build web --debug
```
