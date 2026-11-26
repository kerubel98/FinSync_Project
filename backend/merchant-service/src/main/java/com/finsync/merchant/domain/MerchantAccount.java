package com.finsync.merchant.domain;

import java.util.Objects;

/**
 * A settlement account the merchant registered. The ONLY valid destination for money (INV-2).
 */
public record MerchantAccount(String accountId, String bankCode, String maskedNumber) {
    public MerchantAccount {
        Objects.requireNonNull(accountId, "accountId must not be null");
        Objects.requireNonNull(bankCode, "bankCode must not be null");
        Objects.requireNonNull(maskedNumber, "maskedNumber must not be null");
    }
}
