# Implementation Plan: FinSync v2.1 Delivery Lifecycle & Invariant-7 Hardening

**Plan ID:** `PLAN-V2-1-DELIVERY-LIFECYCLE-2026-11-27`  
**Status:** `IN_PROGRESS`  
**Target Completion:** `2026-11-27`  
**Author:** Principal Architect & Senior Staff Engineer Agent  
**Governing Invariants:**
- `INV-1: National Custody Rule` (Delivery holds backed by Bank-Locked Reserves in `balance-service`)
- `INV-7: Pre-Consumption Escrow & Visual Approval Gate` (GPS $\le 100\text{m}$, QR burn, and mandatory visual customer inspection approval before settlement)

---

## 1. Executive Summary & Context
In FinSync v2.1, the delivery lifecycle undergoes significant hardening:
1. **Full State Machine Progression:**
   `REQUESTED` $\rightarrow$ `RESERVED` $\rightarrow$ `ACCEPTED` $\rightarrow$ `ASSIGNED` $\rightarrow$ `PICKUP_PREPARED` $\rightarrow$ `DISPATCHED` $\rightarrow$ `IN_TRANSIT` $\rightarrow$ `HANDOVER_STARTED` $\rightarrow$ `APPROVED` $\rightarrow$ `SETTLED`.
   Supporting termination states: `DECLINED`, `CANCEL_REQUESTED`, `CANCELLED`, `DISPUTED`.
2. **Item Identification & Proof:**
   Courier captures `ItemPhoto` (with `photoRef` and 1–12 char alphanumeric `itemId`).
3. **Dispatch QR Verification:**
   Courier prepares pickup (`preparePickup`), generating a single-use `PICKUP` QR token. The merchant must scan and verify this token (`dispatch`) before dispatch is confirmed.
4. **Privacy Envelopes:**
   - Unassigned couriers calling `portalView()` see only general zones (`pickup.area`, `dropoff.area`) and the courier fee; recipient contact and full dropoff address remain hidden.
   - Assigned couriers calling `courierView()` have full dropoff address masked (`"Shown after dispatch"`) until the merchant verifies dispatch.
5. **Two-Step Escrow Handover & Customer Visual Gate:**
   - Either courier or customer issues a `HANDOVER` QR token (`issueHandoverCode`).
   - The other party scans it (`startHandover`) within $\le 100\text{m}$ GPS proximity. This burns the token atomically and transitions to `HANDOVER_STARTED`.
   - **Crucial Rule:** Handover scan alone **NEVER** releases funds. The customer must visually inspect the item against the courier photo and execute `approve(byCustomerId)`.
   - Only after `APPROVED` status can `settle()` release the reserve held in `balance-service` (`:3008`), executing atomic split payouts to merchant, courier, and platform.

---

## 2. Pre-Development Audit Check
- Inspected `agent-handoffs/audit/master-audit.md`: Current baseline is 175/175 tests passing across all microservices and Flutter.
- Active containers: 12/12 healthy, including `balance-service` at port 3008.
- Target service: `backend/delivery-service`.

---

## 3. Implementation Steps

### Step 1: Domain Refactoring in `backend/delivery-service`
- Extend `DeliveryStatus.java` with the full v2.1 state enum:
  `REQUESTED`, `RESERVED`, `ACCEPTED`, `ASSIGNED`, `PICKUP_PREPARED`, `DISPATCHED`, `IN_TRANSIT`, `HANDOVER_STARTED`, `APPROVED`, `SETTLED`, `DECLINED`, `CANCEL_REQUESTED`, `CANCELLED`, `DISPUTED`.
- Create domain records/classes:
  - `Place.java` (`area`, `address`, `phone`).
  - `ItemPhoto.java` (`photoRef`, `itemId`).
  - `Item.java` (`name`, `weightKg`, `pictureRef`).
  - Update `Fees.java` (`itemsPrice`, `courierFee`, `serviceFee`, total calculate).
- Refactor `DeliveryOrder.java`:
  - Methods: `reserve()`, `accept()`, `decline()`, `assign()`, `portalView()`, `courierView()`, `preparePickup()`, `dispatch()`, `startTransit()`, `issueHandoverCode()`, `startHandover()`, `approve()`, `dispute()`, `settle()`, `cancelByCustomer()`, `requestCancel()`, `approveCancel()`.

### Step 2: REST Controller & Service Integration
- Refactor `DeliveryController.java` to expose REST endpoints matching the v2.1 specification:
  - `POST /api/v1/deliveries/request`
  - `POST /api/v1/deliveries/{id}/reserve`
  - `POST /api/v1/deliveries/{id}/accept` & `POST /api/v1/deliveries/{id}/decline`
  - `POST /api/v1/deliveries/{id}/assign`
  - `GET /api/v1/deliveries/{id}/portal-view`
  - `GET /api/v1/deliveries/{id}/courier-view`
  - `POST /api/v1/deliveries/{id}/pickup/prepare`
  - `POST /api/v1/deliveries/{id}/dispatch`
  - `POST /api/v1/deliveries/{id}/transit/start`
  - `POST /api/v1/deliveries/{id}/handover/code`
  - `POST /api/v1/deliveries/{id}/handover/start`
  - `POST /api/v1/deliveries/{id}/approve` & `POST /api/v1/deliveries/{id}/dispute`
  - `POST /api/v1/deliveries/{id}/settle`
- Wire `DeliveryController` to call `balance-service` (`http://balance-service:3008/api/v1/balance/reserves/{reserveId}/settle`) on settlement, or fallback to internal mock when disconnected.

### Step 3: Tests & Container Build
- Update Java unit/integration tests in `DeliveryOrderTest.java` and `DeliveryControllerTest.java`.
- Rebuild docker image `finsync_project-delivery-service` and restart container `finsync-delivery-service`.
- Verify REST endpoints live on port 3006.

### Step 4: Flutter Live E2E Integration Test
- Update `mobile/finsync_mobile/lib/core/network/api_client.dart` with delivery v2.1 methods.
- Update `mobile/finsync_mobile/test/live_backend_e2e_test.dart` to verify the complete end-to-end lifecycle:
  1. Reserve customer funds in balance-service.
  2. Create delivery order and bind reserve.
  3. Merchant accept.
  4. Courier assign.
  5. Privacy check: `courierView` hides address.
  6. Courier prepare pickup with `ItemPhoto`.
  7. Merchant dispatch scan.
  8. Courier start transit (`courierView` now shows address).
  9. Handover QR issuance & proximity verification scan $\le 100\text{m}$.
  10. Assert attempt to `settle` before customer approval fails with 400 Bad Request.
  11. Customer visual inspection & approval `approve(byCustomerId)`.
  12. Settle order: verifies reserve payout split against `balance-service`.

### Step 5: Verification & Governance
- Run all tests.
- Update plan index, audit index, and session handoff.
