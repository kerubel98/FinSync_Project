---
description: Resume coding work from the most recent session handoff.
---

# /resume Command

When you invoke `/resume`, the agent must:

1. **Read Handoff Document:**
   - Read `agent-handoffs/session-handoff.md`.
   - Identify the current task, completed work, current state, and next steps.

2. **Inspect Only Necessary Files:**
   - Verify current code and container state without scanning the entire repository.
   - Do not redo completed work unless it is broken or incomplete.

3. **Respond Promptly:**
   - State what task is being resumed.
   - State where the previous session stopped.
   - State what actionable step will be worked on.

4. **Execute Immediately:**
   - Proceed with implementation without waiting for redundant approval.
   - Run relevant tests to verify changes.
   - Update `agent-handoffs/session-handoff.md` after meaningful progress.
