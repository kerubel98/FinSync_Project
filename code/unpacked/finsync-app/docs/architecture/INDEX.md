# Architectural Documentation Index

Welcome to the **FinSync on EthSwitch** Architectural Documentation repository. This directory contains the authoritative system architecture, domain models, cryptographic designs, operational governance policies, and infrastructure specifications.

---

## Document Catalog

| Document | Purpose & Scope | Status | Last Updated |
| :--- | :--- | :---: | :---: |
| [ARCHITECTURE.md](file:///C:/Users/hp/Downloads/FinSync_Project/docs/architecture/ARCHITECTURE.md) | **System Architecture & SOLID Class Contracts**<br>Comprehensive technical specification covering the v2 EthSwitch-owned non-custodial model, 7 microservice responsibilities, asymmetric ECDSA QR cryptography, double-entry mathematical balancing, and AWS/hybrid cloud topology. | **Approved / Active** | 2026-11-24 |
| [OPERATIONAL_GOVERNANCE.md](file:///C:/Users/hp/Downloads/FinSync_Project/docs/architecture/OPERATIONAL_GOVERNANCE.md) | **Operational Governance & Policy Engine**<br>Two-tier governance rules (`strict` vs `loose` presets), cashier anti-collusion separation of interest, audit logging in PostgreSQL (`rules JSONB`), cashier daily closing, and Ministry of Revenues (MOR) fiscal tax integration. | **Approved / Active** | 2026-11-24 |

---

## Architectural Principles Quick Reference

1. **National Custody Rule:** Banks hold all funds; EthSwitch coordinates rails; FinSync never holds deposits or acts as a custodial wallet.
2. **Authority of Price:** Callers send item IDs and quantities, never prices. Prices strictly resolve from inventory catalogs (`IPriceSource`).
3. **Beneficiary Lockdown:** Money flows strictly to authorized `MerchantAccount` destinations. Cashiers are never beneficiaries.
4. **Asymmetric QR Tokens:** Signed with NIST P-256 (`secp256r1`) ECDSA private keys. Mobile apps cache public keys for instant offline verification. Single-use nonces are invalidated atomically in Redis.
5. **Double-Entry Balance Constraint:** Every journal posting requires $\sum \text{Debits} = \sum \text{Credits} \neq 0$ enforced at the PostgreSQL constraint level.
6. **Pre-Consumption Escrow:** Delivery handover codes are only burned after verifying GPS proximity ($\le 100\text{m}$), recipient identity, and order status.

---

## Navigation
* [Back to Master Documentation Index](file:///C:/Users/hp/Downloads/FinSync_Project/docs/INDEX.md)
* [Implementation Plans](file:///C:/Users/hp/Downloads/FinSync_Project/docs/plan/INDEX.md)
* [Sign-Offs & Audits](file:///C:/Users/hp/Downloads/FinSync_Project/docs/sign-offs/INDEX.md)
