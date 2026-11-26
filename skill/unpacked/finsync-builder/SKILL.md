---
name: finsync-builder
description: "Use this skill whenever writing, scaffolding, testing or reviewing code or design for the FinSync platform (version 2, owned by EthSwitch): payments by QR, merchants and cashiers, inventory, governance policy, double-entry books, end-of-day close, delivery with fund lock, Pay Later, market and virtual shops, tax-authority integration. Trigger on any request to implement a FinSync service, class, state machine, QR token, ledger entry, endpoint or schema, even when the user only names a component (for example 'build the PaymentRequest', 'add the cashier eligibility check', 'implement the delivery lock', 'wire the EthSwitch gateway'). Also use it before starting any phase, to confirm build order, exit criteria and which questions are still open. Not for unrelated coding."
---

# FinSync Builder (version 2, EthSwitch)

FinSync is a payment and commerce super-app owned by EthSwitch. **Banks hold the money.** FinSync coordinates payments,
merchants, cashiers, delivery and records. Version 1 (SMS parsing, per-bank adapters, mirror accounts) is gone: never
reintroduce `SMSListenerModule`, `MirrorAccount`, `BankAdapter` or a shadow balance.

## Before writing code
1. **Phase.** Read `references/phase-plan.md`. Build in phase order; Phase 0 must prove fund lock and split first.
2. **Contract.** For any class in `references/class-design.md`, match it exactly (names, signatures, principle).
3. **Rules.** Read `references/security-compliance.md`. The fixed rules there are not configurable and not optional.
4. **Open questions.** Read `references/open-questions.md`. If your task depends on an unanswered question, say so and
   build behind the interface listed there, never around it.

## Non-negotiable rules (summary)
- Money goes only to a `MerchantAccount` the merchant registered. A cashier is never a beneficiary.
- Callers send item ids and quantities, never prices. Prices come from inventory (`IPriceSource`).
- Cashier-generated QR tokens are server-issued, signed, timestamped, short-lived and single-use.
- A user who owns an unrelated business cannot become a cashier; an active cashier cannot register a business.
- Governance can loosen approvals, limits and QR expiry, but never the fixed rules; every change is audited.
- Ledgers are double-entry and append-only. Corrections are new entries.
- Payer limits are enforced server-side at payment time.
- Verify a delivery QR (signature, expiry, payer, location) BEFORE consuming it, so a failed remote scan cannot burn the real customer's code.

## Implementation status (verified)
All 7 core microservices are implemented with clean SOLID domain logic, HTTP REST servers (:3001 through :3007),
live PostgreSQL 16 persistence (16 relational tables with balance triggers), Redis 7 atomic nonce store,
asymmetric NIST P-256 ECDSA QR signing, and Kafka 7.6 transactional outbox streaming. 85 / 85 tests passing.

## Repository layout
```
services/         user (:3001), bank-gateway (:3002), payment (:3003), merchant (:3004),
                  ledger (:3005), delivery (:3006), tax-gateway (:3007)
infra/postgres/   schema.sql (16 tables, triggers, indexes)
infra/terraform/  VPC, MSK, RDS, ALB (PostgreSQL double-entry, no Cassandra)
docs/             architecture/, plan/, sign-offs/, INDEX.md
agent-handoffs/   session-handoff.md
```
Each service is independent; services never import each other's code or read each other's databases. Share shapes
through small local interfaces (for example `IPriceSource` in payment-service).

## Custom Agent Directives
- `/summarize`: Generates or updates the self-contained session handoff at `agent-handoffs/session-handoff.md`.
- `/resume`: Resumes work efficiently from `agent-handoffs/session-handoff.md` without re-investigating.
- `/audit`: Executes an exhaustive audit against the 7 invariants, tests, and security controls, updating `docs/sign-offs/AUDIT_REPORT.md`.

## Working on a task
Write the class to its contract, add a unit test for each rule it enforces (especially the fraud rules), run
`npm test --workspaces --if-present`, and note any deliberate deviation in `docs/DECISIONS.md`.

## References
- `references/architecture.md` services, flows, datastores
- `references/class-design.md` class contracts
- `references/data-models-api.md` state machines, ledger accounts, QR token
- `references/phase-plan.md` phases and exit criteria
- `references/security-compliance.md` rules, risks
- `references/open-questions.md` open questions and the defaults applied
