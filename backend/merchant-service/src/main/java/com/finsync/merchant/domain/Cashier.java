package com.finsync.merchant.domain;

import java.util.Objects;
import java.util.UUID;

/**
 * Cashier (SRP): a user's role under ONE merchant (INV-2, INV-5).
 * Never holds a settlement account of their own.
 */
public class Cashier {

    private final String cashierId;
    private final String userId;
    private final String merchantId;
    private boolean active;

    public Cashier(String userId, String merchantId, String cashierId, boolean active) {
        this.userId = Objects.requireNonNull(userId, "userId must not be null");
        this.merchantId = Objects.requireNonNull(merchantId, "merchantId must not be null");
        this.cashierId = cashierId != null ? cashierId : UUID.randomUUID().toString();
        this.active = active;
    }

    public Cashier(String userId, String merchantId, String cashierId) {
        this(userId, merchantId, cashierId, true);
    }

    public Cashier(String userId, String merchantId) {
        this(userId, merchantId, UUID.randomUUID().toString(), true);
    }

    public String getCashierId() {
        return cashierId;
    }

    public String getUserId() {
        return userId;
    }

    public String getMerchantId() {
        return merchantId;
    }

    public boolean isActive() {
        return active;
    }

    public void setActive(boolean active) {
        this.active = active;
    }
}
