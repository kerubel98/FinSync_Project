package com.finsync.merchant.domain;

import java.util.*;

/**
 * Merchant (SRP): business identity, TIN and authorization (INV-2).
 * Virtual-only merchants require stricter review.
 */
public class Merchant {

    private final String merchantId;
    private final String ownerUserId;
    private final String tin;
    private final MerchantKind kind;
    private AuthStatus authStatus;
    private final Map<String, MerchantAccount> accounts;

    public Merchant(String ownerUserId, String tin, MerchantKind kind, String merchantId, AuthStatus authStatus) {
        this.ownerUserId = Objects.requireNonNull(ownerUserId, "ownerUserId must not be null");
        this.tin = Objects.requireNonNull(tin, "tin must not be null");
        this.kind = Objects.requireNonNull(kind, "kind must not be null");
        this.merchantId = merchantId != null ? merchantId : UUID.randomUUID().toString();
        this.authStatus = authStatus != null ? authStatus : AuthStatus.PENDING;
        this.accounts = new LinkedHashMap<>();
    }

    public Merchant(String ownerUserId, String tin, MerchantKind kind, String merchantId) {
        this(ownerUserId, tin, kind, merchantId, AuthStatus.PENDING);
    }

    public Merchant(String ownerUserId, String tin, MerchantKind kind) {
        this(ownerUserId, tin, kind, UUID.randomUUID().toString(), AuthStatus.PENDING);
    }

    public String getMerchantId() {
        return merchantId;
    }

    public String getOwnerUserId() {
        return ownerUserId;
    }

    public String getTin() {
        return tin;
    }

    public MerchantKind getKind() {
        return kind;
    }

    public AuthStatus getAuthStatus() {
        return authStatus;
    }

    public void setAuthStatus(AuthStatus authStatus) {
        this.authStatus = authStatus;
    }

    public void addAccount(MerchantAccount account) {
        Objects.requireNonNull(account, "account must not be null");
        this.accounts.put(account.accountId(), account);
    }

    public List<MerchantAccount> getAccounts() {
        return new ArrayList<>(this.accounts.values());
    }

    public Set<String> registeredAccountIds() {
        return Collections.unmodifiableSet(this.accounts.keySet());
    }

    /**
     * Authorize merchant based on TIN verification and virtual business review.
     */
    public void authorize(boolean tinVerified, boolean virtualReviewPassed) {
        if (!tinVerified) {
            this.authStatus = AuthStatus.REJECTED;
            return;
        }
        if (this.kind == MerchantKind.VIRTUAL && !virtualReviewPassed) {
            this.authStatus = AuthStatus.PENDING;
            return;
        }
        this.authStatus = AuthStatus.AUTHORIZED;
    }

    public boolean canSell() {
        return this.authStatus == AuthStatus.AUTHORIZED && !this.accounts.isEmpty();
    }
}
