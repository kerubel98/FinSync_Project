package com.finsync.user.domain;

import java.util.Objects;
import java.util.UUID;

public class LinkedBankAccount {

    private final String accountId;
    private final String userId;
    private final String bankCode;
    private final String maskedNumber;
    private boolean isDefault;

    public LinkedBankAccount(String accountId, String userId, String bankCode, String maskedNumber, boolean isDefault) {
        this.accountId = accountId != null ? accountId : UUID.randomUUID().toString();
        this.userId = Objects.requireNonNull(userId, "userId must not be null");
        this.bankCode = Objects.requireNonNull(bankCode, "bankCode must not be null");
        this.maskedNumber = Objects.requireNonNull(maskedNumber, "maskedNumber must not be null");
        this.isDefault = isDefault;
    }

    public String getAccountId() {
        return accountId;
    }

    public String getUserId() {
        return userId;
    }

    public String getBankCode() {
        return bankCode;
    }

    public String getMaskedNumber() {
        return maskedNumber;
    }

    public boolean isDefault() {
        return isDefault;
    }

    public void setDefault(boolean isDefault) {
        this.isDefault = isDefault;
    }
}
