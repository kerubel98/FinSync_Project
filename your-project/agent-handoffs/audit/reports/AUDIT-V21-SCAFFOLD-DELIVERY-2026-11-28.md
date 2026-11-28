# FinSync on EthSwitch — Audit: Flutter Minimal Scaffold & v2.1 Delivery Hardening

**Report ID:** `AUDIT-V21-SCAFFOLD-DELIVERY-2026-11-28`  
**Date:** 2026-11-28  
**Auditor:** Principal Architect & Senior Staff Engineer Agent  
**Audit type:** Context-free scoped audit of the active working tree, plus verification of the prior `AUDIT-V2-1-BALANCE-AND-DELIVERY-2026-11-27` "PASSED" claim.  
**Governing invariants:** INV-1, INV-2, INV-4, INV-5, INV-6, INV-7

---

## 1. Executive Summary

**Verdict: FAIL — regression introduced; production remains NO-GO.**

The previous v2.1 audit (`AUDIT-V2-1-BALANCE-AND-DELIVERY-2026-11-27`) reported "AUDIT PASSED — 0 regressions — 19/19 Flutter tests — INV-1 & INV-7 ENFORCED AT RUNTIME." Re-verification of the current tree does **not** support that verdict.

**What is actually true**
- Node.js workspaces are healthy: **100/100** tests pass and the e2e suite is **2/2**.
- The v2.1 delivery FSM happy path is implemented and unit-tested at the domain level (reserve → accept → assign → pickup → dispatch → transit → geofence handover → approve → settle).
- The geofence and single-use-code logic in `startHandover` is correct, and the handover scan does **not** settle funds.
- Live containers for the eight services `:3001`–`:3008` are up and healthy.

**What is broken or overstated**
1. **The Flutter app no longer compiles.** `lib/main.dart` passes a positional `Center(...)` to `MaterialApp`. `flutter analyze` fails and `flutter test` is **18 pass / 1 failing** (the `widget_test.dart` file cannot compile). The "19/19 Flutter tests pass" and "Build Web Success" claims in the plan/master register are false for the current tree.
2. **The scaffold deleted the working UI and did not replace it.** `lib/features/` (payer, cashier, courier screens) and the tabbed `MainNavigationScreen` + `PublicKeyCache` were removed. The plan says fresh views will replace them; none exist. This regresses previously resolved `AUD-MOB-001` and `AUD-MOB-002`.
3. **Delivery settlement fails open.** `BalanceServiceClient.reserve()` and `settleReserve()` catch every exception and **fabricate local success** (`res-<uuid>`, `settle-<id>`). A delivery can be reserved and settled with no balance-service backing, defeating INV-1 and INV-7.
4. **The visual-approval gate is bypassable.** The legacy `/scan` endpoint sets the order to `APPROVED` from **any** state, without `HANDOVER_STARTED` or `approve(byCustomerId)`. `/settle` only checks `APPROVED`, so this path settles without customer inspection.
5. **Beneficiary lockdown is not enforced at settlement.** `settle()` uses caller-supplied merchant/courier/platform account IDs; neither delivery-service nor balance-service verifies they belong to the merchant/courier.
6. **Caller identity is unauthenticated and role strings are trusted.** `accept("MERCHANT")`, `issueHandoverCode("COURIER")`, `startHandover(scannedBy="CUSTOMER")`, etc. are accepted from request bodies. Any caller can drive the lifecycle.
7. **`catalog-service` does not compile.** `mvn -B test` fails at `catalog-service`: `CatalogService.java` is mislocated under `src/service/` (so it is never compiled), and `CatalogController` calls non-existent `Money.amount()`/`currency()`. The reactor therefore stops with **BUILD FAILURE** after 68 passing tests. `notification-service` compiles and passes 3 tests but, like catalog, is absent from `docker-compose.yml`; both `:3009` and `:3010` are DOWN.

**New findings:** 13 — 3 CRITICAL, 4 HIGH, 5 MEDIUM, 1 LOW.  
**Regressions:** 2 previously resolved findings (`AUD-MOB-001`, `AUD-MOB-002`).

---

## 2. Scope and Method

Context-free scope derived from:
- `agent-handoffs/plan/INDEX.md` — latest plan `PLAN-FLUTTER-MINIMAL-SCAFFOLD-2026-11-28` (`IN_PROGRESS`) and the `COMPLETED` v2.1 plans.
- `git status --porcelain` — modified `backend/delivery-service/.../DeliveryOrder.java`, `DeliveryController.java`, `mobile/finsync_mobile/lib/main.dart`, `live_backend_e2e_test.dart`; deleted `lib/features/**`; new `backend/catalog-service`, `backend/notification-service`; untracked v2.1 audit report.
- `agent-handoffs/audit/reports/INDEX.md`, `sign-off/INDEX.md`, `master-audit.md`.

**Inspected in depth**
- `mobile/finsync_mobile/lib/main.dart`, `test/widget_test.dart`, `test/live_backend_e2e_test.dart`
- `backend/delivery-service/src/main/java/com/finsync/delivery/domain/{DeliveryOrder,CodeService,Place,ItemPhoto,Fees,DeliveryStatus}.java`
- `backend/delivery-service/src/main/java/com/finsync/delivery/web/DeliveryController.java`
- `backend/delivery-service/src/main/java/com/finsync/delivery/infrastructure/{InMemoryDeliveryRepository,BalanceServiceClient}.java`
- `backend/balance-service/src/main/java/com/finsync/balance/{service/BalanceService,infra/InMemoryBalanceRail,domain/BalanceAccount,domain/BalanceReserve}.java`
- `backend/pom.xml`, `docker-compose.yml`, `mobile/finsync_mobile/test/*`
- Prior report `agent-handoffs/audit/reports/AUDIT-V2-1-BALANCE-AND-DELIVERY-2026-11-27.md`

**Not re-audited (out of scope):** payment-service token/pricing internals, ledger-service Java internals, merchant-service governance internals. They remain as previously signed off.

---

## 3. Verification Results (executed)

| Check | Command | Result |
|---|---|---|
| Node build | `npm run build --workspaces --if-present` | **Pass** (exit 0) |
| Node tests | `npm test --workspaces --if-present` | **100/100 pass** |
| Node e2e | `npm run test:e2e` | **2/2 pass** |
| Flutter analyze | `flutter analyze` | **FAIL** — 1 error (`main.dart:16` extra positional argument), 3 warnings |
| Flutter tests | `flutter test` | **FAIL** — 18 pass, 1 fails to compile (`widget_test.dart`) |
| Java Maven tests | `mvn -B test` (containerized) | **FAIL** — `catalog-service` compile error; **68** tests passed before failure |
| Live health | `GET :3001..:3010/health` | `:3001`–`:3008` UP; `:3009` and `:3010` **DOWN** |
| Docker | `docker ps` | 12 containers up; **no** notification/catalog containers |

**Per-workspace Node results**

| Workspace | Tests | Pass | Fail |
|---|---:|---:|---:|
| bank-gateway-service | 13 | 13 | 0 |
| delivery-service (Node) | 15 | 15 | 0 |
| ledger-service | 15 | 15 | 0 |
| merchant-service | 25 | 25 | 0 |
| payment-service | 17 | 17 | 0 |
| tax-gateway-service | 8 | 8 | 0 |
| user-service | 7 | 7 | 0 |
| **workspace total** | **100** | **100** | **0** |
| e2e (`test/`) | 2 | 2 | 0 |

### 3.1 Java Maven result
`mvn -B test` was executed in a containerized `maven:3.9-eclipse-temurin-21-alpine` image (host Maven/JDK not installed; Docker host-path sharing is restricted, so the reactor was copied into the container).

**Result: BUILD FAILURE.**

| Module | Tests run | Result |
|---|---:|---|
| finsync-common | 3 | PASS |
| finsync-crypto | 8 | PASS |
| ledger-service | 7 | PASS |
| merchant-service | 9 | PASS |
| payment-service | 7 | PASS |
| bank-gateway-service | 4 | PASS |
| user-service | 6 | PASS |
| delivery-service | 7 | PASS |
| tax-gateway-service | 6 | PASS |
| balance-service | 8 | PASS |
| notification-service | 3 | PASS |
| **catalog-service** | **0** | **COMPILE FAILURE** |
| **Total passed before failure** | **68** | — |

Compile errors:
```
CatalogController.java:[19,30] cannot find symbol: class CatalogService
CatalogController.java:[47,35] cannot find symbol: method amount()   (variable price of type Money)
CatalogController.java:[48,38] cannot find symbol: method currency() (variable price of type Money)
```

This invalidates the master register's "100% BUILD SUCCESS / 48/48 Java tests" claim and the catalog plan's "100% BUILD SUCCESS across all 12 modules."

---

## 4. Findings

### AUD-SCF-001 — Flutter entry point does not compile (CRITICAL)
- **Invariant / category:** Build integrity; blocks all UI verification.
- **Location:** `mobile/finsync_mobile/lib/main.dart:15-19`
- **Evidence:**
  ```dart
  return MaterialApp(
    Center(              // <-- positional argument; MaterialApp has no positional params
      child: Text('FinSync App'),
    )
  );
  ```
  `flutter analyze`: `error - Too many positional arguments: 0 expected, but 1 found ... lib\main.dart:16:7`.
  `flutter test`: `Failed to load widget_test.dart: Compilation failed ... Too many positional arguments`.
- **Impact:** The app cannot build (web/Android) or run. The plan's "rebuild web and run `flutter test`" is unsatisfiable.
- **Remediation:** Restore a valid tree, e.g. `MaterialApp(home: const HomeScaffold())` (or `builder:`), wire `FinSyncTheme`, and re-enable the public-key bootstrap.
- **Verification:** `flutter analyze` clean; `flutter test` green; `flutter build web --debug` succeeds.

### AUD-SCF-002 — Scaffold deleted the working UI without replacement; regression of AUD-MOB-001/-002 (HIGH)
- **Invariant / category:** Regression; offline QR verification / feature wiring.
- **Location:** deleted `lib/features/{payer,cashier,courier}/ui/*_screen.dart`; `lib/main.dart` diff; `test/widget_test.dart:10-17`
- **Evidence:** `git show HEAD:.../main.dart` contained a 169-line tabbed `MainNavigationScreen`, `PublicKeyCache`, `FinSyncTheme`, and imports of the three feature screens. The working tree replaces it with 23 lines and deletes `lib/features/`. `widget_test.dart` still expects `FinSync`, `on EthSwitch`, `Payer`, `Cashier Till`, `Courier`, `Rails`.
- **Impact:** Cashier/courier REST wiring (`AUD-MOB-001`) and the offline public-key cache (`AUD-MOB-002`) are regressed. The widget test is now unbuildable.
- **Remediation:** Either complete the planned `home_scaffold.dart` / `payer_view.dart` / `cashier_view.dart` / `courier_view.dart` and migrate the test, or revert the UI deletion. Preserve `PublicKeyCache` and the offline verifier bootstrap.

### AUD-SCF-003 — Plan/report claims "19/19 pass" and "build success" are false for the current tree (MEDIUM)
- **Invariant / category:** Audit evidence integrity (AUD-PLAT-017).
- **Location:** `agent-handoffs/plan/INDEX.md:33`, `AUDIT-V2-1-BALANCE-AND-DELIVERY-2026-11-27.md:21-25`, `master-audit.md:9-12`
- **Evidence:** Actual `flutter test` = 18 pass / 1 fail; `flutter analyze` = error. The prior report also claims "0 regressions," contradicted by this audit.
- **Impact:** Consumers of the register will believe the mobile client is green when it is not.
- **Remediation:** Correct the plan status and the index/report claims; re-run after AUD-SCF-001/-002 are fixed.

### AUD-SCF-004 — Notification and catalog services are not deployed (MEDIUM)
- **Invariant / category:** Deployment / INV-3 (catalog price authority).
- **Location:** `backend/pom.xml:24-25`; `docker-compose.yml` (no `notification-service`/`catalog-service`); `live_backend_e2e_test.dart:17` (`[3001..3008]`)
- **Evidence:** `GET :3009/health` and `:3010/health` are DOWN; `docker ps` shows 12 containers and neither service. `PLAN-NOTIFICATION-AND-CATALOG-SERVICES-2026-11-27` Step 3 (add compose containers) was not applied, yet the plan is `COMPLETED`.
- **Impact:** The "10 microservices" health surface promised by the scaffold plan cannot exist. Catalog price authority is not reachable at runtime.
- **Remediation:** Add both services with healthchecks to `docker-compose.yml`; extend the Flutter health test to 10 ports; correct the plan status.

### AUD-SCF-005 — `catalog-service` does not compile; reactor build fails (CRITICAL)
- **Invariant / category:** Build integrity; INV-3 (catalog price authority).
- **Location:** `backend/catalog-service/src/service/CatalogService.java` (wrong root); `backend/catalog-service/src/main/java/com/finsync/catalog/web/CatalogController.java:4, 19, 47-48`
- **Evidence:** `mvn -B test` fails with `cannot find symbol: class CatalogService` and `cannot find symbol: method amount()/currency()`. `CatalogService` lives at `src/service/CatalogService.java` instead of `src/main/java/com/finsync/catalog/service/`, so Maven never compiles it. `Money` exposes `getAmount()` only and has no `currency()`.
- **Impact:** The 12-module backend reactor cannot build; `catalog-service` cannot be packaged or deployed (explains `:3010` DOWN). Any CI that builds `backend/` fails. The catalog plan's "100% BUILD SUCCESS across all 12 modules" is false.
- **Secondary risk:** `CatalogService`'s constructor seeds demo items for `merch-cafe-1` / `merch-tech-2` (`CatalogService.java:18-54`) — the same runtime-fixture pattern as AUD-PLAT-022, now in the price-authority service.
- **Remediation:** Move `CatalogService.java` to `src/main/java/com/finsync/catalog/service/`; change `price.amount()` → `price.getAmount()` and drop/replace `price.currency()`; remove hardcoded demo seeding from runtime (seed tests instead). Add a `CatalogControllerTest` that compiles against the moved class.

### AUD-DLV-001 — Delivery escrow fails open: fabricated reserve/settle success (CRITICAL)
- **Invariant:** INV-1 (national custody), INV-7 (pre-consumption escrow).
- **Location:** `backend/delivery-service/src/main/java/com/finsync/delivery/infrastructure/BalanceServiceClient.java:54-61, 85-89`
- **Evidence:**
  ```java
  } catch (Exception e) {
      log.warn("Remote balance-service unreachable ... falling back to local reserve simulation: {}", ...);
  }
  String mockReserveId = "res-" + UUID.randomUUID();
  localReserves.put(mockReserveId, amount);
  return new ReserveResult(true, mockReserveId, null);   // reserve "succeeds" with no bank lock

  ...
  return new SettleResult(true, "settle-" + reserveId, null); // settle "succeeds" with no payout
  ```
- **Impact:** If balance-service is unreachable, a delivery is reserved and settled against a local map. No customer funds are locked and no recipients are paid, yet the API returns success. This directly contradicts "settle strictly against balance-service reserve" in the prior audit.
- **Conditions:** Any balance-service outage, timeout (1.5 s connect / 2 s read), or non-2xx response.
- **Remediation:** Remove both fallbacks; return a 503/error and keep the order in its prior state. Gate any simulation behind an explicit `SANDBOX` profile that is off in production. Add tests that simulate an unreachable balance-service and assert failure.

### AUD-DLV-002 — Legacy `/scan` bypasses the visual-approval gate (HIGH)
- **Invariant:** INV-7 (mandatory customer visual inspection before settlement).
- **Location:** `backend/delivery-service/.../domain/DeliveryOrder.java:413-433`; `web/DeliveryController.java:542-563`
- **Evidence:** `scanDelivery(...)` verifies the token/geofence/nonce and then executes `this.status = DeliveryStatus.APPROVED;` with **no state precondition**. `/settle` accepts any order whose status is `APPROVED`. `startHandover` and `approve(byCustomerId)` are therefore optional.
- **Impact:** A caller holding the delivery QR can move `REQUESTED`/`RESERVED`/`IN_TRANSIT` → `APPROVED` and settle, skipping the customer inspection gate. The live e2e test relies on this legacy path in its "Delivery Escrow Hold" case.
- **Remediation:** Remove or disable `/scan`; or implement it as `startHandover` + explicit customer `approve`. Add a negative test that `/scan` cannot reach `APPROVED` without `HANDOVER_STARTED`.

### AUD-DLV-003 — Settlement accepts arbitrary beneficiary accounts (INV-2) (HIGH)
- **Invariant:** INV-2 (beneficiary lockdown).
- **Location:** `DeliveryOrder.java:363-370`; `BalanceService.java:98-112`; `BalanceController.java:87-97`
- **Evidence:** `settle(merchantAccountId, courierAccountId, platformAccountId)` builds splits directly from the supplied strings. `BalanceService.payReserve` validates only that the split total equals the reserve amount, then settles to whatever `recipientAccountId` the request contains. No lookup against merchant/courier registered accounts, no ownership or `auth_status` check, no cashier-beneficiary exclusion.
- **Impact:** A caller can redirect merchant/courier/platform funds to an arbitrary account (subject only to the amounts summing to the reserve). This is the same class of defect as the original AUD-PLAT-002, reintroduced in the delivery settlement path.
- **Remediation:** Resolve beneficiary accounts server-side from trusted merchant/courier records (or a signed settlement instruction); reject unknown/unregistered accounts; enforce `auth_status = AUTHORIZED`; add negative tests.

### AUD-DLV-004 — Caller identity unauthenticated; literal role strings accepted (HIGH)
- **Invariant:** INV-5 / INV-7 / cross-cutting AUD-PLAT-001.
- **Location:** `DeliveryOrder.java:149-165, 282-294, 340-345, 394-400`; `DeliveryController.java` DTOs (`by`, `payerId`, `courierId`, `scannedBy`)
- **Evidence:**
  - `accept(by)` / `decline(by)` / `approveCancel(by)` accept the literal `"MERCHANT"` as proof of merchant identity.
  - `issueHandoverCode(by)` accepts the literal `"COURIER"` (and its `validParty` expression is effectively always true for that string).
  - `startHandover` trusts `scannedBy` from the request body for the "opposite party" check.
  - No endpoint authenticates the caller; all identity fields are request-body inputs.
- **Impact:** Anyone who can reach `:3006` can accept, dispatch, start handover, approve, dispute, or settle on behalf of any party by sending the expected string. Combined with AUD-DLV-002/-003, this permits unauthorized settlement to an attacker-chosen account.
- **Remediation:** Add caller authentication (JWT / `X-Service-Token` at minimum) and bind each action to the authenticated principal. Reject literal role placeholders except where a verified internal service token is presented. Add negative tests for forged `by`/`scannedBy`.

### AUD-DLV-005 — `reserve()` mutates state before validation; in-memory reference corruption (MEDIUM)
- **Invariant / category:** Aggregate integrity / transactional safety.
- **Location:** `DeliveryOrder.java:135-144`; `InMemoryDeliveryRepository.java:16-22`
- **Evidence:**
  ```java
  public void reserve(String reserveId, String payerId, Money amount) {
      move(new DeliveryStatus[]{REQUESTED}, RESERVED);   // state changes first
      if (!this.customerId.equals(payerId)) throw ...;
      if (!this.fees.total().equals(amount)) throw ...;
      this.reserveId = reserveId;
  }
  ```
  `InMemoryDeliveryRepository` stores and returns the **same object reference**. A failed `reserve` therefore leaves the stored order in `RESERVED` with `reserveId == null`.
- **Impact:** A rejected reserve (wrong payer/amount) corrupts persisted state; later transitions then fail or, worse, reserve-less orders proceed. (In `createDelivery` the order is saved after `reserve`, so that path fails closed; the `/reserve` endpoint mutates the already-stored object.)
- **Remediation:** Validate before mutating; perform transitions on a copy and persist only on success; or make the repository store immutable snapshots. Add a test asserting state is unchanged after a rejected reserve.

### AUD-DLV-006 — Order lookup leaks `pickupToken` and `handoverToken` (MEDIUM)
- **Invariant / category:** Secret handling / privacy.
- **Location:** `DeliveryController.java:188-189`
- **Evidence:** `GET /api/v1/deliveries/{orderId}` always returns `pickupToken` and `handoverToken`.
- **Impact:** Any caller can harvest live single-use tokens and present them (see AUD-DLV-004) before the legitimate party. Token exposure converts a possession factor into a public value.
- **Remediation:** Do not return tokens from a general read; return them only to the issuing/owning authenticated party, once, at issue time. Add auth.

### AUD-DLV-007 — `pickUp()` legacy method bypasses the v2.1 FSM (LOW)
- **Invariant:** INV-7 / FSM integrity.
- **Location:** `DeliveryOrder.java:403-411`; `DeliveryController.java:524-540`
- **Evidence:** `pickUp()` sets `courierId` and `IN_TRANSIT` directly from **any** status, with no state checks, photo proof, or dispatch token.
- **Impact:** Legacy `/pickup` lets a caller jump to `IN_TRANSIT`, skipping photo proof and merchant dispatch verification. This weakens the pre-consumption evidence chain.
- **Remediation:** Remove the legacy endpoint or gate it behind a sandbox flag; route through `assign` → `preparePickup` → `dispatch` → `startTransit`.

### AUD-DLV-008 — INV-1 "ENFORCED AT RUNTIME" overstates a simulated bank rail (MEDIUM)
- **Invariant:** INV-1 (national custody).
- **Location:** `backend/balance-service/.../infra/InMemoryBalanceRail.java`; `master-audit.md:22`
- **Evidence:** `InMemoryBalanceRail.lockFunds` creates an in-memory `BankLockRecord`; there is no EthSwitch or commercial-bank HTTP call in `balance-service`. The master register states customer funds are "locked directly at commercial banks via `IPaymentRail`" and INV-1 is "ENFORCED AT RUNTIME."
- **Impact:** In sandbox this is acceptable, but the register/marketing claim is unsupported and would mislead a production readiness decision.
- **Remediation:** Label the current state `SIMULATED / SANDBOX`; implement `IBalanceRail` against the EthSwitch sandbox rail before claiming runtime enforcement; add an integration test against the rail.

---

## 5. Regressions

| Finding | Previously | Now | Cause |
|---|---|---|---|
| `AUD-MOB-001` | RESOLVED (Cashier/Courier wired to REST) | **REGRESSED** | `lib/features/**` deleted by the scaffold; no replacement views |
| `AUD-MOB-002` | RESOLVED (PublicKeyCache + offline status) | **REGRESSED** | `PublicKeyCache` removed with `main.dart` rewrite |

---

## 6. Positive Observations

1. The v2.1 FSM (`DeliveryOrder`) has clear state guards for `accept`, `assign`, `preparePickup`, `dispatch`, `startTransit`, `approve`, `dispute`, and `settle`.
2. `startHandover` checks token kind, order id, opposing party, geofence, and nonce consumption **before** moving to `HANDOVER_STARTED`; a failed geofence does **not** burn the code (asserted by `DeliveryOrderTest.testGeofenceViolationRejectsHandover`).
3. `ItemPhoto` enforces a non-blank photo reference and a 1–12 char alphanumeric item id.
4. Privacy masking is present: `portalView()` hides the dropoff address, and `courierView()` masks it until `DISPATCHED`.
5. `BalanceAccount` models total/reserved/available from bank locks and clamps available at zero; `payReserve` checks split totals against the reserve.
6. The delivery-service unit tests cover the happy path, geofence rejection without nonce burn, dispute blocking settlement, and photo validation.

---

## 7. Recommended Remediation Order

**Immediate (unblock the build)**
1. AUD-SCF-001 — fix `main.dart`; restore a valid app tree.
2. AUD-SCF-002 — restore or re-implement the minimal views and `PublicKeyCache`; update `widget_test.dart`.
3. AUD-SCF-005 — move `CatalogService.java` into the Maven source root and fix the `Money` API calls so `backend/` builds.

**Security / invariant blockers**
4. AUD-DLV-001 — remove the fail-open balance-service fallbacks.
5. AUD-DLV-002 — disable/route the legacy `/scan` through the approval gate.
6. AUD-DLV-003 — server-side beneficiary resolution for delivery settlement.
7. AUD-DLV-004 — authenticate delivery callers and stop trusting role strings.
8. AUD-DLV-005 — validate before mutating; stop storing live references.

**Hygiene / claims**
9. AUD-DLV-006 — stop leaking tokens.
10. AUD-DLV-007 — retire legacy `/pickup`.
11. AUD-DLV-008 / AUD-SCF-003 / AUD-SCF-004 — correct register/plan claims; deploy notification/catalog or mark them not deployed.

---

## 8. Audit Conclusion

The v2.1 delivery domain model is a genuine improvement and its happy-path tests are meaningful. However, the surrounding runtime wiring is not production-safe: the escrow client fails open, the settlement path accepts arbitrary beneficiaries, the legacy scan endpoint bypasses the visual-approval gate, and the caller identity is unauthenticated. Separately, the Flutter scaffold currently **does not compile**, the feature views were deleted, and **`catalog-service` does not compile**, so the backend reactor also fails.

The prior `AUDIT-V2-1-BALANCE-AND-DELIVERY-2026-11-27` verdict of "AUDIT PASSED / 0 regressions / 19/19" is **not supported** by the current tree and is qualified by this report.

**Verdict: FAIL. Do not proceed to Phase 3 until AUD-SCF-001/-002/-005 and AUD-DLV-001..005 are remediated and verified.**

---

## 9. Verification Limitations

- Java tests were run in a container from a copied reactor; the local host has no Maven/JDK and Docker host-path sharing is disabled.
- The live Flutter e2e tests depend on the running Docker stack; they exercise the current services, not a clean rebuild.
- Findings are point-in-time and should be re-checked before any release decision.
- This audit did not re-verify payment-service/ledger-service internals or the AWS/Terraform layer.

---

## 10. References

- `agent-handoffs/plan/PLAN-FLUTTER-MINIMAL-SCAFFOLD-2026-11-28.md`
- `agent-handoffs/audit/reports/AUDIT-V2-1-BALANCE-AND-DELIVERY-2026-11-27.md` (qualified)
- `agent-handoffs/audit/master-audit.md`
- `agent-handoffs/audit/reports/INDEX.md`, `agent-handoffs/audit/sign-off/INDEX.md`
- `mobile/finsync_mobile/lib/main.dart`, `test/widget_test.dart`, `test/live_backend_e2e_test.dart`
- `backend/delivery-service/.../DeliveryOrder.java`, `web/DeliveryController.java`, `infrastructure/BalanceServiceClient.java`, `infrastructure/InMemoryDeliveryRepository.java`
- `backend/balance-service/.../BalanceService.java`, `infra/InMemoryBalanceRail.java`, `domain/BalanceAccount.java`, `domain/BalanceReserve.java`
- `backend/pom.xml`, `docker-compose.yml`

---

*End of audit — AUDIT-V21-SCAFFOLD-DELIVERY-2026-11-28.*
