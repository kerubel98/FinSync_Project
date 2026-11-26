package com.finsync.merchant.domain;

import java.util.List;
import java.util.Objects;

/**
 * Cashier Eligibility & Anti-Collusion Rules (INV-5).
 * Cashiers cannot own unrelated businesses; active cashiers cannot register businesses.
 */
public class CashierEligibility {

    private final IOwnershipLookup lookup;

    public record EligibilityResult(boolean eligible, String reason) {
        public static EligibilityResult success() {
            return new EligibilityResult(true, null);
        }
        public static EligibilityResult denied(String reason) {
            return new EligibilityResult(false, reason);
        }
    }

    public record BusinessRegistrationResult(boolean allowed, String reason) {
        public static BusinessRegistrationResult permit() {
            return new BusinessRegistrationResult(true, null);
        }
        public static BusinessRegistrationResult deny(String reason) {
            return new BusinessRegistrationResult(false, reason);
        }
    }

    public CashierEligibility(IOwnershipLookup lookup) {
        this.lookup = Objects.requireNonNull(lookup, "lookup must not be null");
    }

    /**
     * Blocks anyone who owns a business or account unrelated to this merchant (stops fake-business collection).
     */
    public EligibilityResult check(String userId, Merchant merchant) {
        List<IOwnershipLookup.OwnedBusiness> owned = lookup.businessesOwnedBy(userId);
        boolean foreign = owned.stream()
                .anyMatch(b -> !b.merchantId().equals(merchant.getMerchantId()) && !b.tin().equals(merchant.getTin()));
        if (foreign) {
            return EligibilityResult.denied("User owns a business unrelated to this merchant");
        }
        return EligibilityResult.success();
    }

    /**
     * Reverse rule: an active cashier cannot open a separate business.
     */
    public BusinessRegistrationResult mayRegisterBusiness(int activeCashierships) {
        if (activeCashierships > 0) {
            return BusinessRegistrationResult.deny("Active cashiers cannot register a separate business");
        }
        return BusinessRegistrationResult.permit();
    }
}
