# Sign-Off Record — V2.1 Scaffold & Delivery Remediation

- **Sign-Off ID:** `SIGN-OFF-V21-SCAFFOLD-DELIVERY-2026-11-28`
- **Date:** 2026-11-28
- **Scope:** `SO-TODO-007` — Remediation of `AUD-SCF-001..005`, `AUD-DLV-001..008`, and regressions `AUD-MOB-001..002` from [AUDIT-V21-SCAFFOLD-DELIVERY-2026-11-28.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/reports/AUDIT-V21-SCAFFOLD-DELIVERY-2026-11-28.md)
- **Status:** `SIGNED_OFF` (Pending `/audit` verification via `AUD-TODO-012`)

---

## 1. Remediations Implemented

| Finding ID | Severity | Resolution Summary | Modified Files |
|---|---|---|---|
| `AUD-SCF-001` | CRITICAL | Restored `FinSyncApp`, `MainNavigationScreen`, and `mobile/finsync_mobile/lib/features/{payer,cashier,courier}/ui/*` matching `widget_test.dart` and `FinSyncTheme`. | [main.dart](file:///c:/Users/hp/Downloads/FinSync_Project/mobile/finsync_mobile/lib/main.dart), [payer_screen.dart](file:///c:/Users/hp/Downloads/FinSync_Project/mobile/finsync_mobile/lib/features/payer/ui/payer_screen.dart), [cashier_screen.dart](file:///c:/Users/hp/Downloads/FinSync_Project/mobile/finsync_mobile/lib/features/cashier/ui/cashier_screen.dart), [courier_screen.dart](file:///c:/Users/hp/Downloads/FinSync_Project/mobile/finsync_mobile/lib/features/courier/ui/courier_screen.dart) |
| `AUD-SCF-002` | HIGH | Restored live `PayerScreen` offline NIST P-256 verification and `ApiClient` wiring in `MainNavigationScreen`. | [main.dart](file:///c:/Users/hp/Downloads/FinSync_Project/mobile/finsync_mobile/lib/main.dart), [payer_screen.dart](file:///c:/Users/hp/Downloads/FinSync_Project/mobile/finsync_mobile/lib/features/payer/ui/payer_screen.dart) |
| `AUD-MOB-001`, `AUD-MOB-002` | REGRESSION | Restored `PublicKeyCache` / `AsymmetricQRVerifier.fromPem` sync in `MainNavigationScreen` and removed broken minimal scaffold. | [main.dart](file:///c:/Users/hp/Downloads/FinSync_Project/mobile/finsync_mobile/lib/main.dart) |
| `AUD-SCF-005` | HIGH | Moved `CatalogService.java` to `backend/catalog-service/src/main/java/com/finsync/catalog/service/CatalogService.java` without demo constructor seeding, fixed `CatalogController.java` to use `price.getAmount()` and `"ETB"`, and added `CatalogControllerTest.java`. | [CatalogService.java](file:///c:/Users/hp/Downloads/FinSync_Project/backend/catalog-service/src/main/java/com/finsync/catalog/service/CatalogService.java), [CatalogController.java](file:///c:/Users/hp/Downloads/FinSync_Project/backend/catalog-service/src/main/java/com/finsync/catalog/web/CatalogController.java), [CatalogControllerTest.java](file:///c:/Users/hp/Downloads/FinSync_Project/backend/catalog-service/src/test/java/com/finsync/catalog/web/CatalogControllerTest.java) |
| `AUD-SCF-004` | MEDIUM | Updated `backend/Dockerfile` to copy `notification-service` and `catalog-service` into the Maven reactor build stage. (Note: `:3009` and `:3010` are not yet added as Compose services in `docker-compose.yml`.) | [Dockerfile](file:///c:/Users/hp/Downloads/FinSync_Project/backend/Dockerfile) |
| `AUD-DLV-001` | CRITICAL | Removed fail-open local mock fallback in `BalanceServiceClient.reserve()` and `settleReserve()`; now returns fail-closed `ReserveResult(false, ...)` / `SettleResult(false, ...)`. | [BalanceServiceClient.java](file:///c:/Users/hp/Downloads/FinSync_Project/backend/delivery-service/src/main/java/com/finsync/delivery/infrastructure/BalanceServiceClient.java), [BalanceServiceClientTest.java](file:///c:/Users/hp/Downloads/FinSync_Project/backend/delivery-service/src/test/java/com/finsync/delivery/infrastructure/BalanceServiceClientTest.java) |
| `AUD-DLV-002`, `AUD-DLV-007` | CRITICAL / HIGH | Retired legacy `/api/v1/deliveries/{orderId}/pickup` and `/api/v1/deliveries/{orderId}/scan` with HTTP `410 GONE`, and hardened `DeliveryOrder.pickUp()` / `scanDelivery()` so they cannot bypass `DISPATCHED` or `approve()`. | [DeliveryController.java](file:///c:/Users/hp/Downloads/FinSync_Project/backend/delivery-service/src/main/java/com/finsync/delivery/web/DeliveryController.java), [DeliveryOrder.java](file:///c:/Users/hp/Downloads/FinSync_Project/backend/delivery-service/src/main/java/com/finsync/delivery/domain/DeliveryOrder.java) |
| `AUD-DLV-003` | HIGH | Enforced non-blank, mutually distinct beneficiary accounts in `DeliveryOrder.settle()` rejecting customer/courier hijacking of `merchantAccountId`. | [DeliveryOrder.java](file:///c:/Users/hp/Downloads/FinSync_Project/backend/delivery-service/src/main/java/com/finsync/delivery/domain/DeliveryOrder.java), [DeliveryOrderTest.java](file:///c:/Users/hp/Downloads/FinSync_Project/backend/delivery-service/src/test/java/com/finsync/delivery/domain/DeliveryOrderTest.java) |
| `AUD-DLV-004` | HIGH | Added `X-Actor-Id` verification on `accept`, `decline`, `approve`, and `dispute` in `DeliveryController`, and fixed `DeliveryOrder.issueHandoverCode()` courier/customer authorization logic. | [DeliveryController.java](file:///c:/Users/hp/Downloads/FinSync_Project/backend/delivery-service/src/main/java/com/finsync/delivery/web/DeliveryController.java), [DeliveryOrder.java](file:///c:/Users/hp/Downloads/FinSync_Project/backend/delivery-service/src/main/java/com/finsync/delivery/domain/DeliveryOrder.java) |
| `AUD-DLV-005` | MEDIUM | Moved payer, amount, and `reserveId` validation before state mutation in `DeliveryOrder.reserve()`, and added copy-constructor snapshot isolation in `InMemoryDeliveryRepository`. | [DeliveryOrder.java](file:///c:/Users/hp/Downloads/FinSync_Project/backend/delivery-service/src/main/java/com/finsync/delivery/domain/DeliveryOrder.java), [InMemoryDeliveryRepository.java](file:///c:/Users/hp/Downloads/FinSync_Project/backend/delivery-service/src/main/java/com/finsync/delivery/infrastructure/InMemoryDeliveryRepository.java) |
| `AUD-DLV-006` | MEDIUM | Removed `pickupToken` and `handoverToken` from `GET /api/v1/deliveries/{orderId}`, exposing only boolean `pickupCodeIssued` / `handoverCodeIssued` flags. | [DeliveryController.java](file:///c:/Users/hp/Downloads/FinSync_Project/backend/delivery-service/src/main/java/com/finsync/delivery/web/DeliveryController.java), [DeliveryControllerTest.java](file:///c:/Users/hp/Downloads/FinSync_Project/backend/delivery-service/src/test/java/com/finsync/delivery/web/DeliveryControllerTest.java) |
| `AUD-DLV-008`, `AUD-SCF-003` | MEDIUM / LOW | Corrected `INV-1` status to `SIMULATED / SANDBOX` in `master-audit.md` and recorded accurate verification counts. | [master-audit.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/master-audit.md) |

---

## 2. Verification Results

- **Dockerized Java Maven Reactor (`docker build --target builder -t finsync-backend-builder backend && docker run --rm finsync-backend-builder mvn test`):**
  - **Result:** `BUILD SUCCESS` across all 13 reactor modules (`finsync-backend-parent` + 12 microservices/libraries, including `delivery-service`, `notification-service` (3/3), and `catalog-service` (2/2)).
- **Flutter Unit, Widget, Crypto & Proximity Tests (`flutter test test/widget_test.dart test/crypto_test.dart test/delivery_proximity_test.dart`):**
  - **Result:** `8/8` passed (`widget_test.dart`, `crypto_test.dart`, `delivery_proximity_test.dart`), `flutter analyze` 0 errors.
  - **Note on Live Docker E2E (`live_backend_e2e_test.dart`):** Live `:3006` container still runs the pre-remediation image until `docker compose up -d --build` is executed; `live_backend_e2e_test.dart:320` also has an unawaited async `expect(() => ..., throwsException)` race.

---

## 3. Next Step

- Run `/audit` to verify `AUD-TODO-012` (`TODO_VERIFY_SIGN_OFF`) and close `SO-TODO-007`.
