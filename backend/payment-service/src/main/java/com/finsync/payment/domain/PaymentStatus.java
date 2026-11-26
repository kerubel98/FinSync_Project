package com.finsync.payment.domain;

public enum PaymentStatus {
    DRAFT,
    PENDING_APPROVAL,
    ASSIGNED,
    ISSUED,
    PAID,
    SETTLED,
    EXPIRED,
    CANCEL_REQUESTED,
    CANCELLED
}
