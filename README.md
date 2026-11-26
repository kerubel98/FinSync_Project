# FinSync on EthSwitch: project bundle (version 2)

| Folder | Contents |
|---|---|
| code/ | `finsync-app-v2.zip`: seven services (domain code, 33 unit tests), Terraform, local infrastructure files, `docs/DECISIONS.md`. Run `npm install` then `npm test --workspaces --if-present`. |
| skill/ | `finsync-builder.skill`: version 2 skill for AI coding agents (rules, class contracts, state machines, phases, open questions). |
| designs/ | Five mobile screens as editable source (`*.dc.html`) plus `canvas.json`, in the EthioPay palette with a glass look. They need the design canvas to render: open https://claude.ai/artifact/1p3ysYxErdkZRtUuGhX1zc to view, edit, share or export. |
| docs/ | `DOCUMENT_LINKS.md`: links to the four project documents. |
| superseded_v1/ | Version 1 plan (.docx) and repository. Kept for reference only; do not build from them. |

## Known limits
Only the user service has an HTTP layer. No database, Kafka wiring or service authentication yet. The real EthSwitch and
tax-authority clients are unimplemented, QR signing is a development shared secret, and the Terraform edits were not
validated. Open questions (fund lock and split, TIN agency, retail approver) are listed in the final document.
