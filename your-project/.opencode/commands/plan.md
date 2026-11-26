---
description: Create a structured implementation plan under agent-handoffs/plan/ and register it in agent-handoffs/plan/INDEX.md before executing code development.
---

# /plan [feature-name] Command

When you invoke `/plan`:

1. **Check Pending Audit Tasks:**
   - Inspect `agent-handoffs/audit/master-audit.md`.
   - Identify pending audit items or invariant violations in the targeted subsystem.
   - Mandate their remediation first or incorporate as Step 1 of the plan.

2. **Generate Plan Document:**
   - Create `agent-handoffs/plan/PLAN-<FEATURE>-<DATE>.md`.
   - Include:
     - 1. Objective & Requirements
     - 2. Pre-Development Audit Check
     - 3. Invariant Constraints (INV-1 through INV-7)
     - 4. Step-by-Step Implementation Steps
     - 5. Verification Commands (`npm run build`, `npm test`, `npm run test:e2e`)
     - 6. Audit Scope Definition for Context-Free `/audit`

3. **Register in Index:**
   - Add entry to `agent-handoffs/plan/INDEX.md` with status `IN_PROGRESS`.

4. **Proceed to Implementation:**
   - Safely implement code following the 7 invariants.
