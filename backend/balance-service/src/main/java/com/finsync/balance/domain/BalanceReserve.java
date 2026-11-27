package com.finsync.balance.domain;

import com.finsync.common.domain.Money;
import java.util.Objects;
import java.util.UUID;

/**
 * BalanceReserve: an amount set aside inside the balance for one delivery order.
 * In v2.1, delivery holds are reserves inside the balance, not separate bank locks.
 */
public class BalanceReserve {
    public enum Status { HELD, RELEASED, PAID }

    private final String reserveId;
    private final String orderId;
    private final Money amount;
    private Status status;

    public BalanceReserve(String orderId, Money amount) {
        this.reserveId = UUID.randomUUID().toString();
        this.orderId = Objects.requireNonNull(orderId, "orderId must not be null");
        this.amount = Objects.requireNonNull(amount, "amount must not be null");
        this.status = Status.HELD;
    }

    public String getReserveId() { return reserveId; }
    public String getOrderId() { return orderId; }
    public Money getAmount() { return amount; }
    public Status getStatus() { return status; }
    public void setStatus(Status status) { this.status = status; }
}
