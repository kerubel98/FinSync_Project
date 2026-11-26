# Open questions and defaults applied

1. **Can the switch lock funds and split them at settlement?** Assumed yes behind `IPaymentRail`. Prove in Phase 0.
2. **Which agency issues and verifies TINs?** Unknown. Behind `ITaxAuthority`.
3. **Who approves retail cashier carts?** Merchant side only (`approve` accepts the MERCHANT role). Confirm owner vs manager.
4. **Cashier who owns an unrelated business?** Blocked. Alternative: allow with merchant approval.
5. **Cash?** Out of scope.
6. **Gaps found in the requirements** (not yet designed): refunds and returns after settlement; delivery lock expiry and
   disputes; listing rules and moderation for the market and feed; fee schedule; Pay Later consent and legal status;
   data retention for tax reporting.
