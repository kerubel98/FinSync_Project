---
description: Perform a scoped code audit, document evidence-based findings, and update agent-handoffs/audit/master-audit.md. Auto-discovers scope if omitted.
---

# /audit [scope] Command

When you invoke `/audit`:

1. **Autonomous Context-Free Scope Discovery (if [scope] omitted):**
   - Read `agent-handoffs/audit/reports/INDEX.md` (`## Audit TODO Queue`) for any `TODO_VERIFY_SIGN_OFF` or `TODO_AUDIT` items.
   - Read `agent-handoffs/plan/INDEX.md` and the latest plan document in `agent-handoffs/plan/`.
   - Inspect `git status --porcelain` and recently touched files under `services/`, `backend/`, `mobile/`, and `test/`.
   - Read `agent-handoffs/audit/master-audit.md` and `agent-handoffs/audit/sign-off/INDEX.md` to correlate with pending audit/sign-off tasks.
   - Automatically determine the audit scope and applicable 7 Non-Negotiable Invariants.

2. **Verify Sign-Offs & Close Completed Loops:**
   - For any `TODO_VERIFY_SIGN_OFF` row in `agent-handoffs/audit/reports/INDEX.md`, verify the implemented fixes, sign-off file, and tests; mark verified items `CLOSED` in both `reports/INDEX.md` and `sign-off/INDEX.md`.

3. **Inspect Scoped Code (`TODO_AUDIT`):**
   - Inspect only the scoped code and minimum necessary dependencies.
   - Check against the 7 Non-Negotiable Invariants.
   - Do not modify application code during `/audit`.

4. **Execute Verification:**
   - Run builds and tests to gather empirical evidence:
     ```bash
     cd code/unpacked/finsync-app
     npm run build --workspaces --if-present
     npm test --workspaces --if-present
     npm run test:e2e
     ```

5. **Document Findings & Write Sign-Off TODOs:**
   - Assign stable finding IDs (`AUD-<SCOPE>-###`) and severity (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, `INFO`).
   - Create detailed audit report under `agent-handoffs/audit/reports/`.
   - Update `agent-handoffs/audit/reports/INDEX.md` (marking processed `TODO_AUDIT` rows as `AUDITED`).
   - Write `TODO_SIGN_OFF` rows into `agent-handoffs/audit/sign-off/INDEX.md` (`## Sign-Off TODO Queue`) pointing to the audit report file.
   - Update `agent-handoffs/audit/master-audit.md` preserving history.

6. **Subsequent Remediation:**
   - Direct the user to run `/sign-off` to resume remediation, verify fixes, and issue a formal sign-off document.
