package com.finsync.merchant.domain;

import com.finsync.common.domain.Money;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class MerchantTest {

    @Test
    @DisplayName("Merchant authorization requires TIN and registered accounts to sell (INV-2)")
    void testMerchantAuthorizationAndAccountLockdown() {
        Merchant merchant = new Merchant("user-owner-1", "TIN-987654", MerchantKind.PHYSICAL);
        assertThat(merchant.canSell()).isFalse();

        // Authorize with valid TIN
        merchant.authorize(true, false);
        assertThat(merchant.getAuthStatus()).isEqualTo(AuthStatus.AUTHORIZED);
        assertThat(merchant.canSell()).isFalse(); // Still cannot sell without account

        // Add registered merchant account (the ONLY valid destination for funds)
        merchant.addAccount(new MerchantAccount("acc-cbe-001", "CBE", "****1234"));
        assertThat(merchant.canSell()).isTrue();
        assertThat(merchant.registeredAccountIds()).containsExactly("acc-cbe-001");
    }

    @Test
    @DisplayName("Cashier Separation of Interest blocks owners of unrelated businesses (INV-5)")
    void testCashierAntiCollusionSeparationOfInterest() {
        Merchant merchant = new Merchant("owner-1", "TIN-1111", MerchantKind.PHYSICAL, "merch-1");

        // Mock ownership lookup where user-2 owns a foreign business
        IOwnershipLookup foreignOwnerLookup = new IOwnershipLookup() {
            @Override
            public List<OwnedBusiness> businessesOwnedBy(String userId) {
                if ("user-2".equals(userId)) {
                    return List.of(new OwnedBusiness("foreign-merch-99", "TIN-9999"));
                }
                return List.of();
            }

            @Override
            public int countActiveCashierships(String userId) {
                return 0;
            }
        };

        CashierEligibility eligibility = new CashierEligibility(foreignOwnerLookup);
        var check = eligibility.check("user-2", merchant);
        assertThat(check.eligible()).isFalse();
        assertThat(check.reason()).contains("User owns a business unrelated to this merchant");

        // Reverse check: active cashier cannot register business
        var regCheck = eligibility.mayRegisterBusiness(1);
        assertThat(regCheck.allowed()).isFalse();
        assertThat(regCheck.reason()).contains("Active cashiers cannot register a separate business");
    }

    @Test
    @DisplayName("Inventory Item enforces positive price and maintains price audit trail (INV-3)")
    void testInventoryPriceAuthority() {
        assertThatThrownBy(() -> new InventoryItem("item-1", "merch-1", "Coffee", Money.of(-5), 10))
                .isInstanceOf(IllegalArgumentException.class);

        InventoryItem item = new InventoryItem("item-1", "merch-1", "Coffee", Money.of(150), 50);
        assertThat(item.getCurrentPrice()).isEqualTo(Money.of(150));

        item.setPrice(Money.of(180), "manager-user");
        assertThat(item.getCurrentPrice()).isEqualTo(Money.of(180));
        assertThat(item.getPriceHistory()).hasSize(1);
        assertThat(item.getPriceHistory().get(0).from()).isEqualTo(Money.of(150));
        assertThat(item.getPriceHistory().get(0).to()).isEqualTo(Money.of(180));
    }
}
