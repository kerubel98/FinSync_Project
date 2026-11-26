---
description: Create or update a concise, accurate session handoff at agent-handoffs/session-handoff.md for continuing work in a fresh conversation.
---

# /summarize Command

When you invoke `/summarize`:

1. **Review Active Task:** Review the conversation, git diffs, and project files to identify actual progress.
2. **Author Handoff:** Create or update `agent-handoffs/session-handoff.md`.
3. **Structured Format:** Include:
   - 1. Current Task
   - 2. Progress (Completed, Partially completed, Not started)
   - 3. Important Technical Decisions (7 Invariants)
   - 4. Files Involved (Modified vs Inspected)
   - 5. Current State
   - 6. Issues and Blockers
   - 7. Next Steps
   - 8. Verification Results (Tests and builds executed)
   - 9. Continuation Instructions for next agent
4. **Fast & Non-Destructive:** Do not modify application source code just to create a summary. Ensure self-contained clarity.
