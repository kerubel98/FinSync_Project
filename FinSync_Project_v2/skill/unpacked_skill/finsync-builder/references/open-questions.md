# Open questions and defaults applied

1. Can the switch lock a top-up, settle part of it repeatedly, split among recipients, and release the rest? Assumed yes (`IPaymentRail`).
2. Can unused balance be released? Assumed yes, by whole lock.
3. Does a top-up lock expire at the bank? Placeholder 365 days.
4. How do couriers get orders (portal pick, automatic assignment, both)? Portal pick and direct `assign` both exist; rules undecided.
5. Fee schedule: who sets and shows delivery and service fees?
6. Disputes, refunds and returns after settlement; reserve timeouts when a merchant never answers.
7. Which agency verifies TINs? Who approves retail carts (assumed merchant side)?
8. Gaps not yet designed: market moderation, Pay Later consent and legal status, tax calculation and retention, stock reduction on sale, payment idempotency, retry of half-failed payouts.
