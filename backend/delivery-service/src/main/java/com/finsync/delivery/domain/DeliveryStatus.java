package com.finsync.delivery.domain;

public enum DeliveryStatus {
    REQUESTED,
    RESERVED,
    ACCEPTED,
    ASSIGNED,
    PICKUP_PREPARED,
    DISPATCHED,
    IN_TRANSIT,
    HANDOVER_STARTED,
    APPROVED,
    SETTLED,
    DECLINED,
    CANCEL_REQUESTED,
    CANCELLED,
    DISPUTED
}
