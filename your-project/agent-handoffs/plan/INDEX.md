# Development Plans & Implementation Index

This directory stores operational development plans for the **FinSync on EthSwitch** platform. 

## Development Protocol
Every development request follows a strict sequence:
1. **Pending Audit Check:** Inspect [`agent-handoffs/audit/master-audit.md`](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/master-audit.md). If pending audit findings or invariant violations exist in the targeted subsystems, resolve or integrate their remediation first.
2. **Plan Creation:** Author a structured plan document in this directory (`agent-handoffs/plan/PLAN-<FEATURE/DATE>.md`).
3. **Index Registration:** Register the plan in the catalog below with status, scope, target invariants, and date.
4. **Implementation:** Implement according to the plan while maintaining the 7 Non-Negotiable Invariants.
5. **Audit Index Update:** Update [`agent-handoffs/audit/reports/INDEX.md`](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/reports/INDEX.md) with the new scope and readiness for audit.
6. **Autonomous `/audit` Execution:** When `/audit` is invoked without arguments, it reads this index and the latest plan to automatically determine the exact scope, invariants, and test assertions.

---

## Plan Catalog

| Plan ID / Document | Date | Target Scope & Microservices | Target Invariants | Status | Related Audit / Sign-Off |
|:---|:---:|:---|:---|:---:|:---|
| [PHASE_0_PLAN.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/plan/PHASE_0_PLAN.md) | 2026-11-20 | Foundation sandbox verification (all 7 services) | INV-1 through INV-7 | **EXECUTED** | [PHASE_0_EXIT_SIGNOFF.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/sign-off/PHASE_0_EXIT_SIGNOFF.md) |
| [MASTER_IMPLEMENTATION_PLAN.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/plan/MASTER_IMPLEMENTATION_PLAN.md) | 2026-11-25 | 28-month 5-phase national rollout (aligned with Architecture v3.0: NPG/IPS pull, prepaid wallet, T+1 settlement, app-state delivery escrow) | Full Platform Architecture (v3.0) | **BASELINE (v3.0)** | [master-audit.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/master-audit.md) |
| [PLAN-PHASE-A-INVARIANTS-2026-11-24.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/plan/PLAN-PHASE-A-INVARIANTS-2026-11-24.md) | 2026-11-24 | Phase A Critical Invariant Remediation (`payment-service`, `ledger-service`) | INV-2, INV-3, INV-4, INV-6 | **COMPLETED** | [SIGN-OFF-PHASE-A-2026-11-24.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/sign-off/SIGN-OFF-PHASE-A-2026-11-24.md) |
| [PLAN-PHASE-A2-REMEDIATION-2026-11-24.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/plan/PLAN-PHASE-A2-REMEDIATION-2026-11-24.md) | 2026-11-24 | Phase A2 Remediation: Remove Demo Fixtures, Gated Auth, Token Binding (`payment-service`, `ledger-service`) | INV-2, INV-3, INV-4, INV-6 | **COMPLETED** | [SIGN-OFF-PHASE-A2-2026-11-24.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/sign-off/SIGN-OFF-PHASE-A2-2026-11-24.md) |
| [PLAN-FLUTTER-CLIENT-2026-11-24.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/plan/PLAN-FLUTTER-CLIENT-2026-11-24.md) | 2026-11-24 | Phase 1 Flutter Mobile Client (Payer, Cashier Till, Courier Escrow) | INV-2, INV-3, INV-4, INV-5, INV-7 | **COMPLETED** | Verified (12/12 Flutter Tests Pass) |
| [PLAN-JAVA-BACKEND-2026-11-24.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/plan/PLAN-JAVA-BACKEND-2026-11-24.md) | 2026-11-24 | Phase 2 Java Backend Core: Hexagonal Double-Entry Ledger (BigDecimal INV-6) | INV-1, INV-6 | **COMPLETED** | Verified (BUILD SUCCESS, 7/7 JUnit 5 Tests Pass) |
| [PLAN-NPG-PULL-PAYMENT-2026-11-25.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/plan/PLAN-NPG-PULL-PAYMENT-2026-11-25.md) | 2026-11-25 | NPG Route, Account Connect (KYC dispatch, bank redirect, authorization), Fund Pull (EthSwitch lock → payer ledger credit), NPG-route Payment with 2 over-payment guards (`user-service`, `bank-gateway-service`, `ledger-service`, `payment-service`) | INV-1, INV-2, INV-3, INV-4, INV-6 | **COMPLETED** | [SIGN-OFF-NPG-PULL-2026-11-25.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/sign-off/SIGN-OFF-NPG-PULL-2026-11-25.md) (99/99 tests pass) |
| [PLAN-PHASE-B-SECURITY-2026-11-26.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/plan/PLAN-PHASE-B-SECURITY-2026-11-26.md) | 2026-11-26 | Phase B: Platform Security, Caller Auth (`AUD-PLAT-001`), Bank-Backed Delivery Locks (`AUD-PLAT-006`), Peppered National ID (`AUD-PLAT-013`), and Outbox Retry/DLQ (`AUD-PLAT-015`) | INV-1, INV-2, INV-3, INV-4, INV-5, INV-6, INV-7 | **IN_PROGRESS** | Ready for execution |
| [PLAN-JAVA-BACKEND-FULL-MIGRATION-2026-11-26.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/plan/PLAN-JAVA-BACKEND-FULL-MIGRATION-2026-11-26.md) | 2026-11-26 | Full Backend Migration to Java 21 & Spring Boot 3.3 (`finsync-crypto`, `merchant-service`, `payment-service`, `bank-gateway-service`, `delivery-service`, `tax-gateway-service`, `user-service`) | INV-1 through INV-7 | **COMPLETED** | Verified (100% BUILD SUCCESS, 48/48 Java Tests Pass across all 9 modules) |
| [PLAN-CONTAINER-ORCHESTRATION-2026-11-26.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/plan/PLAN-CONTAINER-ORCHESTRATION-2026-11-26.md) | 2026-11-26 | Full Backend Multi-Service Container Orchestration with PostgreSQL, Redis, Kafka, and 7 Java Microservices | INV-1 through INV-7 | **COMPLETED** | Verified (docker compose config & build 100% SUCCESS) |
| [PLAN-V2-1-BALANCE-SERVICE-2026-11-27.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/plan/PLAN-V2-1-BALANCE-SERVICE-2026-11-27.md) | 2026-11-27 | v2.1 Bank-Locked Customer Balance Service (`balance-service`, `bank-gateway-service`) | INV-1, INV-2, INV-6 | **COMPLETED** | Verified (Live Docker Container :3008 & 18/18 Flutter Tests Pass) |
| [PLAN-V2-1-DELIVERY-LIFECYCLE-2026-11-27.md](file:///c:/Users/hp/Downloads\FinSync_Project\agent-handoffs\plan\PLAN-V2-1-DELIVERY-LIFECYCLE-2026-11-27.md) | 2026-11-27 | Phase 2: Delivery Lifecycle v2.1, Photo Proof, Dispatch QR, Privacy Views, Visual Approval Gate, BalanceReserve Settlement (`delivery-service`, `balance-service`) | INV-1, INV-7 | **COMPLETED (verdict qualified 2026-11-28)** | Re-audited: **FAIL** — fail-open `BalanceServiceClient`, legacy `/scan` gate bypass, arbitrary beneficiaries. See [AUDIT-V21-SCAFFOLD-DELIVERY-2026-11-28.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/reports/AUDIT-V21-SCAFFOLD-DELIVERY-2026-11-28.md). |
| [PLAN-NOTIFICATION-AND-CATALOG-SERVICES-2026-11-27.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/plan/PLAN-NOTIFICATION-AND-CATALOG-SERVICES-2026-11-27.md) | 2026-11-27 | Standalone `notification-service` (:3009) & `catalog-service` (:3010) (Java 21 / Spring Boot 3.3 Microservices) | INV-3, INV-4, INV-7 | **COMPLETED (verdict qualified 2026-11-28)** | `catalog-service` **does not compile**; neither service is in `docker-compose.yml` (`:3009`/`:3010` DOWN). See `AUD-SCF-004/-005`. |
| [PLAN-FLUTTER-UI-REDESIGN-ETHIOPAY-2026-11-28.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/plan/PLAN-FLUTTER-UI-REDESIGN-ETHIOPAY-2026-11-28.md) | 2026-11-28 | Redesign Flutter UI with EthioPay Glassmorphism System & 39 HTML Design Screens (`finsync_mobile`) | INV-1 through INV-7 | **COMPLETED (superseded / qualified)** | Current `main.dart` does not compile; Flutter 18/19. Superseded by the minimal-scaffold plan. |
| [PLAN-FLUTTER-MINIMAL-SCAFFOLD-2026-11-28.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/plan/PLAN-FLUTTER-MINIMAL-SCAFFOLD-2026-11-28.md) | 2026-11-28 | Fresh Minimal Flutter Scaffold (`finsync_mobile`) | INV-1 through INV-7 | **IN_PROGRESS — AUDITED FAIL** | `main.dart` broken; feature views deleted; widget test failing. See `AUDIT-V21-SCAFFOLD-DELIVERY-2026-11-28`. |
| [PLAN-LIQUID-GLASS-DESIGNS-AND-FLUTTER-2026-11-28.md](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/plan/PLAN-LIQUID-GLASS-DESIGNS-AND-FLUTTER-2026-11-28.md) | 2026-11-28 | Liquid Glass upgrade for 39 `designs/*.dc.html` boards & full Flutter UI (`mobile/finsync_mobile`) | INV-1 through INV-7 | **COMPLETED** | Ready for `/audit` (`AUD-TODO-013`) |

---

## Required Structure for New Plan Documents (`PLAN-<NAME>-<DATE>.md`)

```markdown
# Development Plan: <Feature / Task Name>

**Plan ID:** `PLAN-<SCOPE>-<DATE>`  
**Date:** YYYY-MM-DD  
**Status:** `PLANNED` | `IN_PROGRESS` | `COMPLETED`  
**Target Services:** e.g. `payment-service`, `merchant-service`  
**Governing Invariants:** e.g. `INV-2`, `INV-3`  

## 1. Objective & Requirements
Clear description of what is being built and why.

## 2. Pre-Development Audit Check
- Check `agent-handoffs/audit/master-audit.md` for open findings in this subsystem.
- Explicitly list pending audit items that must be resolved first or concurrently.

## 3. Invariant Constraints & Guardrails
How the 7 Non-Negotiable Invariants apply to this feature.

## 4. Implementation Steps
- Step 1: Files to create or modify.
- Step 2: Class/interface contracts and domain rules.
- Step 3: REST API endpoints / DTO validation.

## 5. Verification & Testing Strategy
- Commands to compile: `npm run build --workspaces --if-present`
- Unit/integration test files to add or execute.
- E2E lifecycle test verification.

## 6. Audit Scope Definition for Context-Free `/audit`
- Components to inspect: `<list of files>`
- Endpoints to probe: `<HTTP endpoints>`
- Specific invariant assertions to verify.
```
