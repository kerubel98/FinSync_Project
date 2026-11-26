# FinSync on EthSwitch: Master Documentation Portal

Welcome to the central documentation index for **FinSync on EthSwitch (Version 2)** — Ethiopia's national payment and commerce coordination platform.

---

## Documentation Categories

```
docs/
├── architecture/          # Architectural blueprints, SOLID contracts, and governance
│   ├── ARCHITECTURE.md    # System architecture, class designs, ECDSA QR, cloud topology
│   ├── OPERATIONAL_GOVERNANCE.md # Governance policies, cashier rules, audit logs
│   └── INDEX.md           # Architecture directory index
│
├── plan/                  # Strategic roadmaps and sprint-by-sprint operational plans
│   ├── PHASE_0_PLAN.md    # 12-week Phase 0 foundations and sandbox verification plan
│   ├── MASTER_IMPLEMENTATION_PLAN.md # 28-month 5-phase national master plan
│   └── INDEX.md           # Implementation plans directory index
│
└── sign-offs/             # Formal audits, compliance evaluations, and exit gates
    ├── AUDIT_REPORT.md    # Phase 0 formal technical & cryptographic audit (PASSED)
    ├── FINSYNC_CODE_AUDIT.md # Architectural invariants & codebase audit
    ├── PHASE_0_EXIT_SIGNOFF.md # Phase 0 Steering Committee exit sign-off dossier
    └── INDEX.md           # Sign-offs directory index
```

---

## Quick Navigation Links

### 1. Architecture & Design
* 🏛️ **[System Architecture (ARCHITECTURE.md)](file:///C:/Users/hp/Downloads/FinSync_Project/docs/architecture/ARCHITECTURE.md)**: SOLID class contracts, asymmetric QR cryptography, AWS/hybrid topology, and double-entry ledger design.
* 🛡️ **[Operational Governance (OPERATIONAL_GOVERNANCE.md)](file:///C:/Users/hp/Downloads/FinSync_Project/docs/architecture/OPERATIONAL_GOVERNANCE.md)**: Anti-collusion checks, cashier separation of interest, strict/loose policy presets, and daily closing.
* 📑 **[Architecture Folder Index](file:///C:/Users/hp/Downloads/FinSync_Project/docs/architecture/INDEX.md)**

### 2. Implementation Plans
* ⏱️ **[Phase 0 Operational Plan (PHASE_0_PLAN.md)](file:///C:/Users/hp/Downloads/FinSync_Project/docs/plan/PHASE_0_PLAN.md)**: 12-week plan de-risking banking, legal, infrastructure, and cryptographic hypotheses across 5 squads.
* 🗺️ **[28-Month Master Roadmap (MASTER_IMPLEMENTATION_PLAN.md)](file:///C:/Users/hp/Downloads/FinSync_Project/docs/plan/MASTER_IMPLEMENTATION_PLAN.md)**: 5-phase journey from sandbox verification through national retail rollout and Pan-African scaling.
* 📑 **[Plans Folder Index](file:///C:/Users/hp/Downloads/FinSync_Project/docs/plan/INDEX.md)**

### 3. Audits & Formal Sign-Offs
* 🔍 **[Technical Audit Report (AUDIT_REPORT.md)](file:///C:/Users/hp/Downloads/FinSync_Project/docs/sign-offs/AUDIT_REPORT.md)**: Formal audit of class contracts, invariants, test suite, and database constraints.
* ⚖️ **[Codebase Security Audit (FINSYNC_CODE_AUDIT.md)](file:///C:/Users/hp/Downloads/FinSync_Project/docs/sign-offs/FINSYNC_CODE_AUDIT.md)**: In-depth code-level audit of anti-fraud, price authority, and delivery geofencing.
* 📋 **[Phase 0 Exit Dossier (PHASE_0_EXIT_SIGNOFF.md)](file:///C:/Users/hp/Downloads/FinSync_Project/docs/sign-offs/PHASE_0_EXIT_SIGNOFF.md)**: Formal evaluation of Gates G-1 through G-6 for the EthSwitch Steering Committee.
* 📑 **[Sign-Offs Folder Index](file:///C:/Users/hp/Downloads/FinSync_Project/docs/sign-offs/INDEX.md)**

---

## Seven Non-Negotiable Invariants

| # | Invariant | Enforcement Mechanism |
|---|---|---|
| **1** | **National Custody Rule** | Banks hold money; FinSync coordinates payments, governance, delivery, and records. |
| **2** | **Beneficiary Lockdown** | Destination must be a registered `MerchantAccount`; cashiers can never be beneficiaries. |
| **3** | **Authority of Price** | Caller sends item IDs and quantities, never prices; strictly resolved from `IPriceSource`. |
| **4** | **Asymmetric QR Tokens** | NIST P-256 (`secp256r1`) ECDSA signatures with single-use atomic Redis nonce invalidation. |
| **5** | **Cashier Separation of Interest** | Cashiers cannot own unrelated businesses; active cashiers cannot register businesses. |
| **6** | **Double-Entry Balance** | Every ledger entry enforces $\sum \text{Debits} = \sum \text{Credits} \neq 0$ at DB level. |
| **7** | **Pre-Consumption Delivery** | Handover QR tokens only burn after GPS geofence ($\le 100\text{m}$) and recipient identity check. |
