---
name: finsync-builder
description: "Use this skill whenever writing, scaffolding, testing or reviewing code or design for the FinSync platform (version 2.1, owned by EthSwitch): top-up balance locked at the customer's bank, QR payments, merchants and cashiers, inventory, governance, double-entry books, delivery (order box, courier box, pickup code, dispatch, tracking, handover, approval), Pay Later, market and shops, tax-authority integration. Trigger on any request to implement a FinSync service, class, state machine, code, ledger entry, endpoint or schema, even when only a component is named (for example 'build the BalanceAccount', 'add the pickup code', 'implement dispatch', 'wire the EthSwitch gateway'). Also use it before starting any phase, to confirm order, exit criteria and open questions. Not for unrelated coding."
---

# FinSync Builder (version 2.1)

FinSync is a payment and commerce super-app owned by EthSwitch. A customer **tops up from a linked bank; the bank locks
that amount and FinSync records it as the customer's balance**. Payments and delivery reserves draw from that balance,
and paying directly from a bank also works. Never reintroduce SMS parsing, per-bank adapters or a copy of a bank balance.

## Before writing code
1. **Phase.** `references/phase-plan.md`. Phase 0 must prove the bank-lock operations first.
2. **Contract.** Match `references/class-design.md` exactly (names, signatures, principle).
3. **Rules.** Read `references/security-compliance.md`. The fixed rules are not configurable.
4. **Open questions.** `references/open-questions.md`. If a task depends on an unanswered one, say so and build behind the interface named there.

## Non-negotiable rules (summary)
- Money goes only to a `MerchantAccount` the merchant registered. A cashier is never a beneficiary. Callers send item ids and quantities, never prices.
- The balance never goes negative; a reserve never exceeds the available balance; the balance record must match the bank lock every day.
- A delivery reserve is paid out only after the CUSTOMER approves, and only to the parties on the order. A handover scan alone never pays.
- Dispatch happens only when the MERCHANT scans the courier's pickup code.
- Couriers see areas only until an order is assigned, and the full drop-off address only after dispatch. Live tracking goes only to the merchant and customer of that order, only while active.
- Verify a code's signature, expiry, order, person and place BEFORE consuming it, so a failed scan cannot burn the real person's code.
- Cashier-generated payment QR tokens are server-signed, timestamped, short-lived and single-use.
- A user who owns an unrelated business cannot become a cashier; an active cashier cannot register one.
- Ledgers are double-entry and append-only. Payer limits are enforced on the server.

## Implementation status (be honest)
Domain classes with 51 unit tests: user, bank-gateway (rail + in-memory rail), balance, merchant, payment, ledger, delivery,
notification, tax-gateway. **No HTTP layer (except user registration), persistence, Kafka, auth, push or map provider, or
photo storage exists.** The real EthSwitch and tax clients are unimplemented and codes are signed with a development HMAC.

## Layout
`services/` user, bank-gateway, balance, merchant, payment, ledger, delivery, notification, tax-gateway, catalog (stub), ai (stub), ad (stub);
`infra/terraform/`; `docs/DECISIONS.md`. Services never import each other; share shapes through small local interfaces
(for example `IBalanceRail` in balance-service).

## Working on a task
Write the class to its contract, add a unit test for each rule it enforces (especially the fraud and privacy rules), run
`npm test --workspaces --if-present`, and record any deviation in `docs/DECISIONS.md`.

## References
architecture.md · class-design.md · data-models-api.md · phase-plan.md · security-compliance.md · open-questions.md
