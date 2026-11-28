# Development Plan: Standalone Notification & Catalog Microservices

**Plan ID:** `PLAN-NOTIFICATION-AND-CATALOG-SERVICES-2026-11-27`  
**Date:** 2026-11-27  
**Status:** `IN_PROGRESS`  
**Target Scope:** `backend/notification-service` (:3009) & `backend/catalog-service` (:3010) (Java 21 / Spring Boot 3.3 Microservices)  
**Governing Invariants:** `INV-3` (Authority of Price), `INV-4` (Asymmetric QR Tokens), `INV-7` (Pre-Consumption Escrow Notification)  

---

## 1. Objective & Requirements


Extract and implement two standalone Java Spring Boot microservices under `backend/`:
1. **`notification-service` (`:3009`):**
   - Implements `INotifier` interface supporting Push, SMS, and In-App notification channels.
   - Dispatches delivery event notifications: `DISPATCH` (merchant scans pickup QR, alerts customer) and `HANDOVER` (courier proximity arrived, alerts customer for visual inspection).
   - Provides REST endpoints for event triggers and user notification histories.

2. **`catalog-service` (`:3010`):**
   - Implements `ICatalogSource` interface enforcing **Authority of Price (`INV-3`)**.
   - Handles item catalog storage, search by query and category, stock management, and merchant catalog retrieval.
   - Exposes REST endpoints on port `:3010` for marketplace catalog browsing and merchant item management.

---

## 2. Pre-Development Audit Check

- **Master Ledger Status:** Inspected [`agent-handoffs/audit/master-audit.md`](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/master-audit.md).
- **Subsystem Correlation:**
  - `AUD-PLAT-004`: Authority of price strictly enforced. Catalog service items must resolve prices from DB without caller override.
  - `AUD-PLAT-016`: Strict DTO validation on all REST endpoints.

---

## 3. Invariant Alignment & Client Guardrails

1. **Authority of Price (`INV-3`):** `CatalogService` returns immutable unit prices. `payment-service` and `merchant-service` cross-verify item prices against `:3010`.
2. **Pre-Consumption Escrow (`INV-7`):** `NotificationService` emits dispatch and handover visual inspection alerts without triggering fund release.

---

## 4. Implementation Steps

### Step 1: `notification-service` (`backend/notification-service` :3009)
- Create `pom.xml`, `NotificationServiceApplication.java`.
- Domain models: `Notification`, `NotificationChannel`, `NotificationType`, `NotificationRequest`.
- Application service `NotificationService` implementing `INotifier`.
- Controller `NotificationController`:
  - `POST /api/v1/notifications/send`
  - `POST /api/v1/notifications/delivery/dispatch`
  - `POST /api/v1/notifications/delivery/handover`
  - `GET /api/v1/notifications/user/{userId}`
  - `GET /health`

### Step 2: `catalog-service` (`backend/catalog-service` :3010)
- Create `pom.xml`, `CatalogServiceApplication.java`.
- Domain models: `CatalogItem`, `MarketCatalog`, `ItemCategory`.
- Application service `CatalogService` enforcing `INV-3`.
- Controller `CatalogController`:
  - `GET /api/v1/catalog/items/{id}`
  - `GET /api/v1/catalog/merchant/{merchantId}`
  - `GET /api/v1/catalog/search`
  - `POST /api/v1/catalog/items`
  - `GET /health`

### Step 3: Parent POM & Container Integration
- Register `notification-service` and `catalog-service` in `backend/pom.xml`.
- Add containers `finsync-notification-service` (:3009) and `finsync-catalog-service` (:3010) in `docker-compose.yml`.

---

## 5. Verification Commands

```bash
cd backend
mvn clean test
```

Expected Outcome: 100% BUILD SUCCESS across all 12 backend Java modules including `notification-service` and `catalog-service`.
