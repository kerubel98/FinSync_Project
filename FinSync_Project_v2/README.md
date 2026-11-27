# FinSync on EthSwitch: project bundle (version 2.1)

| Folder | Contents |
|---|---|
| code/ | `finsync-app-v2.1.zip`: nine services (domain code, 51 unit tests), Terraform, local infrastructure files, `docs/DECISIONS.md`. Run `npm install` then `npm test --workspaces --if-present`. |
| skill/ | `finsync-builder.skill`: version 2.1 skill for AI coding agents. |
| designs/ | All screens as editable source (`*.dc.html`) plus `canvas.json`, in the EthioPay palette with a glass look. They need the design canvas to render: open https://claude.ai/artifact/1p3ysYxErdkZRtUuGhX1zc to view, edit, share or export. |
| docs/ | `DOCUMENT_LINKS.md`: links to the four project documents. |
| superseded_v1/ | Version 1 plan and repository. Reference only; do not build from them. |

## Known limits
Only the user service has an HTTP layer. No database, Kafka wiring, service authentication, map or push provider, or photo
storage yet. The EthSwitch and tax-authority clients are unimplemented, codes use a development shared secret, and the
Terraform edits were not validated. The Amharic screen is a sample that needs a native speaker's review. Open questions
(top-up lock and repeated partial settlement, TIN agency, retail approver, courier assignment, fees) are in the final document.
