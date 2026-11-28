# Multi-Stage Build for FinSync Java 21 / Spring Boot 3.3 Microservices
FROM maven:3.9-eclipse-temurin-21-alpine AS builder
WORKDIR /build

COPY pom.xml .
COPY finsync-common ./finsync-common
COPY finsync-crypto ./finsync-crypto
COPY ledger-service ./ledger-service
COPY merchant-service ./merchant-service
COPY payment-service ./payment-service
COPY bank-gateway-service ./bank-gateway-service
COPY user-service ./user-service
COPY delivery-service ./delivery-service
COPY tax-gateway-service ./tax-gateway-service
COPY balance-service ./balance-service
COPY notification-service ./notification-service
COPY catalog-service ./catalog-service

# Build and package all microservices into executable JARs
RUN mvn clean package -DskipTests

# Base runner image
FROM eclipse-temurin:21-jre-alpine AS base-runner
WORKDIR /app
RUN addgroup -S finsync && adduser -S finsync -G finsync
USER finsync

# 1. User Service (:3001)
FROM base-runner AS user-service
COPY --from=builder /build/user-service/target/user-service-0.3.0-SNAPSHOT.jar app.jar
EXPOSE 3001
ENTRYPOINT ["java", "-jar", "app.jar"]

# 2. Bank Gateway Service (:3002)
FROM base-runner AS bank-gateway-service
COPY --from=builder /build/bank-gateway-service/target/bank-gateway-service-0.3.0-SNAPSHOT.jar app.jar
EXPOSE 3002
ENTRYPOINT ["java", "-jar", "app.jar"]

# 3. Payment Service (:3003)
FROM base-runner AS payment-service
COPY --from=builder /build/payment-service/target/payment-service-0.3.0-SNAPSHOT.jar app.jar
EXPOSE 3003
ENTRYPOINT ["java", "-jar", "app.jar"]

# 4. Merchant Service (:3004)
FROM base-runner AS merchant-service
COPY --from=builder /build/merchant-service/target/merchant-service-0.3.0-SNAPSHOT.jar app.jar
EXPOSE 3004
ENTRYPOINT ["java", "-jar", "app.jar"]

# 5. Ledger Service (:3005)
FROM base-runner AS ledger-service
COPY --from=builder /build/ledger-service/target/ledger-service-0.3.0-SNAPSHOT.jar app.jar
EXPOSE 3005
ENTRYPOINT ["java", "-jar", "app.jar"]

# 6. Delivery Service (:3006)
FROM base-runner AS delivery-service
COPY --from=builder /build/delivery-service/target/delivery-service-0.3.0-SNAPSHOT.jar app.jar
EXPOSE 3006
ENTRYPOINT ["java", "-jar", "app.jar"]

# 7. Tax Gateway Service (:3007)
FROM base-runner AS tax-gateway-service
COPY --from=builder /build/tax-gateway-service/target/tax-gateway-service-0.3.0-SNAPSHOT.jar app.jar
EXPOSE 3007
ENTRYPOINT ["java", "-jar", "app.jar"]

# 8. Balance Service (:3008)
FROM base-runner AS balance-service
COPY --from=builder /build/balance-service/target/balance-service-0.3.0-SNAPSHOT.jar app.jar
EXPOSE 3008
ENTRYPOINT ["java", "-jar", "app.jar"]
