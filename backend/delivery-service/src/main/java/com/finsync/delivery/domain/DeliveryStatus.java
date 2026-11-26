package com.finsync.delivery.domain;

public enum DeliveryStatus {
    REQUESTED,
    FUNDS_LOCKED,
    MERCHANT_CONFIRMED,
    PICKED_UP,
    DELIVERED,
    SETTLED,
    CANCEL_REQUESTED,
    CANCELLED
}
