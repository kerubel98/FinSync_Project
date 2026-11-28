# Implementation Plan: Standalone Notification & Catalog Microservices

Implement two missing standalone Java Spring Boot 3.3 / Java 21 microservices under `backend/`:
1. **`notification-service` (`:3009`):** Push, SMS, and In-App delivery event notifications (`DISPATCH`, `HANDOVER`, `PAYMENT`).
2. **`catalog-service` (`:3010`):** Marketplace product catalog, item search, category filtering, and Authority of Price (`INV-3`) enforcement.

## Proposed Changes

### `backend/`

#### [NEW] [pom.xml](file:///C:/Users/hp/Downloads/FinSync_Project/backend/notification-service/pom.xml)
Maven descriptor for `notification-service`.

#### [NEW] [NotificationServiceApplication.java](file:///C:/Users/hp/Downloads/FinSync_Project/backend/notification-service/src/main/java/com/finsync/notification/NotificationServiceApplication.java)
Spring Boot main application class.

#### [NEW] [Notification.java](file:///C:/Users/hp/Downloads/FinSync_Project/backend/notification-service/src/main/java/com/finsync/notification/domain/Notification.java)
Domain record representing notifications.

#### [NEW] [NotificationController.java](file:///C:/Users/hp/Downloads/FinSync_Project/backend/notification-service/src/main/java/com/finsync/notification/web/NotificationController.java)
REST Controller exposing `:3009` endpoints.

---

#### [NEW] [pom.xml](file:///C:/Users/hp/Downloads/FinSync_Project/backend/catalog-service/pom.xml)
Maven descriptor for `catalog-service`.

#### [NEW] [CatalogServiceApplication.java](file:///C:/Users/hp/Downloads/FinSync_Project/backend/catalog-service/src/main/java/com/finsync/catalog/CatalogServiceApplication.java)
Spring Boot main application class.

#### [NEW] [CatalogItem.java](file:///C:/Users/hp/Downloads/FinSync_Project/backend/catalog-service/src/main/java/com/finsync/catalog/domain/CatalogItem.java)
Domain model for catalog items.

#### [NEW] [CatalogController.java](file:///C:/Users/hp/Downloads/FinSync_Project/backend/catalog-service/src/main/java/com/finsync/catalog/web/CatalogController.java)
REST Controller exposing `:3010` endpoints.

---

#### [MODIFY] [pom.xml](file:///C:/Users/hp/Downloads/FinSync_Project/backend/pom.xml)
Add `<module>notification-service</module>` and `<module>catalog-service</module>`.

#### [MODIFY] [docker-compose.yml](file:///C:/Users/hp/Downloads/FinSync_Project/docker-compose.yml)
Add services `finsync-notification-service` (:3009) and `finsync-catalog-service` (:3010).

## Verification Plan

### Automated Tests
- Run `mvn clean test` across the backend modules.
- Add WebMvc tests for `NotificationControllerTest` and `CatalogControllerTest`.
