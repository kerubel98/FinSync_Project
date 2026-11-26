---
description: Resume outstanding audit remediation, verify fixes, and generate remediation sign-off in agent-handoffs/audit/sign-off/.
---

# /sign-off Command

When you invoke `/sign-off`, execute the audit remediation and sign-off procedure:

1. **Read Audit Context & Sign-Off TODO Queue:**
   - Read `agent-handoffs/audit/sign-off/INDEX.md` (`## Sign-Off TODO Queue`) and `agent-handoffs/audit/master-audit.md`.
   - Read relevant audit reports linked in `TODO_SIGN_OFF` rows under `agent-handoffs/audit/reports/`.
   - Read previous sign-offs in `agent-handoffs/audit/sign-off/`.

2. **Identify Pending Findings (Unconditional Remediation Rule):**
   - Review all outstanding findings (`OPEN`, `NEW`, `PARTIALLY RESOLVED`, `REGRESSION`) and their dependencies.
   - **Even if no code changes were made since the last audit**, if open audit gaps exist in `agent-handoffs/audit/master-audit.md`, you MUST proceed to fix them rather than stopping or returning a status-only summary.
   - Formulate a prioritized, safe remediation plan starting with `CRITICAL` and `HIGH` findings.

3. **Implement Safe Fixes:**
   - Implement code corrections adhering to the 7 invariants.
   - Do not stop at planning when `/sign-off` is invoked; proceed directly with safe fixes unless blocked by an external dependency or required user decision.

4. **Verify Fixes:**
   - Execute targeted tests, builds, and code checks across affected stacks:
     ```bash
     cd code/unpacked/finsync-app && npm test --workspaces --if-present && npm run test:e2e
     cd mobile/finsync_mobile && flutter test
     docker build -t finsync-backend-test backend
     ```

5. **Generate Sign-Off Dossier:**
   - Create `agent-handoffs/audit/sign-off/SIGN-OFF-<SCOPE>-<DATE>.md`.
   - Include: metadata, original audit references, findings addressed, implementation summary, files modified, verification evidence, remaining findings, residual risks, conclusion (`FULL SIGN-OFF`, `PARTIAL SIGN-OFF`, or `NO SIGN-OFF`).

6. **Update Sign-Off Index, Audit Index (Verification TODO) & Master Register:**
   - Update `agent-handoffs/audit/sign-off/INDEX.md` marking addressed `TODO_SIGN_OFF` rows as `SIGNED_OFF`.
   - Add a `TODO_VERIFY_SIGN_OFF` row to `agent-handoffs/audit/reports/INDEX.md` (`## Audit TODO Queue`) linking the new sign-off file and recommending `/audit` to verify and close the audit.
   - Update original audit report in `agent-handoffs/audit/reports/` with sign-off cross-reference.
   - Update finding statuses in `agent-handoffs/audit/master-audit.md`, preserving unresolved findings.

7. **Final Summary:**
   - Report fixes completed, test results, remaining findings, files modified, sign-off file path, and updated master register path.
