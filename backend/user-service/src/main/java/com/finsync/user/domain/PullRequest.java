package com.finsync.user.domain;

import com.finsync.common.domain.Money;

import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

public class PullRequest {

    private final String pullId;
    private final String userId;
    private final PullRoute route;
    private final Money amount;
    private final String idempotencyKey;
    private final Instant createdAt;

    private PullStatus status;
    private String pullRef;
    private String errorMessage;
    private Instant completedAt;

    public PullRequest(
            String pullId,
            String userId,
            PullRoute route,
            Money amount,
            String idempotencyKey,
            PullStatus status,
            String pullRef,
            String errorMessage,
            Instant createdAt,
            Instant completedAt
    ) {
        this.pullId = pullId != null ? pullId : UUID.randomUUID().toString();
        this.userId = Objects.requireNonNull(userId, "userId must not be null");
        this.route = Objects.requireNonNull(route, "route must not be null");
        this.amount = Objects.requireNonNull(amount, "amount must not be null");
        this.idempotencyKey = Objects.requireNonNull(idempotencyKey, "idempotencyKey must not be null");
        this.status = status != null ? status : PullStatus.PENDING;
        this.pullRef = pullRef;
        this.errorMessage = errorMessage;
        this.createdAt = createdAt != null ? createdAt : Instant.now();
        this.completedAt = completedAt;
    }

    public PullRequest(String userId, PullRoute route, Money amount, String idempotencyKey) {
        this(UUID.randomUUID().toString(), userId, route, amount, idempotencyKey, PullStatus.PENDING, null, null, Instant.now(), null);
    }

    public String getPullId() {
        return pullId;
    }

    public String getUserId() {
        return userId;
    }

    public PullRoute getRoute() {
        return route;
    }

    public Money getAmount() {
        return amount;
    }

    public String getIdempotencyKey() {
        return idempotencyKey;
    }

    public PullStatus getStatus() {
        return status;
    }

    public String getPullRef() {
        return pullRef;
    }

    public String getErrorMessage() {
        return errorMessage;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getCompletedAt() {
        return completedAt;
    }

    public void succeed(String pullRef) {
        this.status = PullStatus.SUCCEEDED;
        this.pullRef = pullRef;
        this.completedAt = Instant.now();
    }

    public void fail(String error) {
        this.status = PullStatus.FAILED;
        this.errorMessage = error;
        this.completedAt = Instant.now();
    }
}
