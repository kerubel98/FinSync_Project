# Operational Plan: Full Backend Multi-Service Container Orchestration

**Plan ID:** `PLAN-CONTAINER-ORCHESTRATION-2026-11-26`  
**Date:** 2026-11-26  
**Status:** `COMPLETED`  
**Target Services:** All 7 Java backend microservices (`user-service`, `bank-gateway-service`, `payment-service`, `merchant-service`, `ledger-service`, `delivery-service`, `tax-gateway-service`) + Infrastructure (PostgreSQL, Redis, Kafka, Zookeeper)  
**Governing Invariants:** `INV-1` through `INV-7`

---

## 1. Objective & Requirements
Create a production-grade, multi-service Docker Compose orchestration layout that enables starting the complete FinSync platform with a single `docker compose up` command.
The layout provides:
1. **Containerized Infrastructure:**
   - PostgreSQL 16 (on internal `5432`, external `5433`) with automatic schema initialization from `code/unpacked/finsync-app/infra/postgres/schema.sql`.
   - Redis 7 (on port `6379`) with memory persistence and healthchecks.
   - Confluent Kafka 7.6 & Zookeeper 7.6 for transactional outbox streaming.
2. **Java 21 Microservice Containers:**
   - Multi-stage build in `backend/Dockerfile` producing minimal `eclipse-temurin:21-jre-alpine` runtime images (~76.7 MB per image).
   - Standardized port mappings matching national platform specifications:
     - `user-service`: `:3001`
     - `bank-gateway-service`: `:3002`
     - `payment-service`: `:3003`
     - `merchant-service`: `:3004`
     - `ledger-service`: `:3005`
     - `delivery-service`: `:3006`
     - `tax-gateway-service`: `:3007`
3. **Environment & Inter-Service Connectivity:**
   - Dedicated Docker bridge network (`finsync-net`).
   - Standardized service URLs (`http://bank-gateway-service:3002`, `http://ledger-service:3005`, etc.).
   - Healthcheck dependencies ensuring services only boot once database and cache instances are ready.

---

## 2. Pre-Development Audit Check
- Master ledger [`agent-handoffs/audit/master-audit.md`](file:///c:/Users/hp/Downloads/FinSync_Project/agent-handoffs/audit/master-audit.md) verified: 160/160 tests passing.
- `AUD-TODO-004` and `AUD-TODO-005` closed; `SIGN-OFF-JAVA-BACKEND-2026-11-26.md` executed.
- No blocking defects in core domain logic.

---

## 3. Implementation Steps (Completed)
1. **Multi-Target Layered Dockerfile:**
   - Authored `backend/Dockerfile` with a multi-stage builder (`maven:3.9-eclipse-temurin-21-alpine`) and runtime target stages using `eclipse-temurin:21-jre-alpine`.
2. **Author Root `docker-compose.yml`:**
   - Defined infrastructure services (`postgres`, `redis`, `zookeeper`, `kafka`) with volume mounts, healthchecks, and entrypoint scripts.
   - Defined all 7 microservice specifications with healthcheck conditions, restart policies, and inter-service environment variables.
3. **Verification Evidence:**
   - Validated YAML syntax and dependencies: `docker compose config` (Exit code: 0).
   - Built all 7 service images: `docker compose build` (Exit code: 0).
   - Image footprints verified: 7 lightweight containers (~76.7 MB compressed each).
