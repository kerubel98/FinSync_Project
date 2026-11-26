package com.finsync.payment.domain;

import com.finsync.common.domain.Money;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PaymentRequestTest {

    private final IPriceSource priceSource = (merchantId, itemId) -> {
        if ("coffee".equals(itemId)) return Optional.of(new IPriceSource.ItemPrice("Coffee", Money.of(40)));
        if ("cake".equals(itemId)) return Optional.of(new IPriceSource.ItemPrice("Cake", Money.of(75)));
        return Optional.empty();
    };

    @Test
    @DisplayName("Payment Creation enforces Beneficiary Lockdown (INV-2) and Price Authority (INV-3)")
    void testCreationInvariants() {
        Set<String> registeredAccounts = Set.of("acc-cbe-authorized");

        // INV-2: Destination not in registered accounts
        assertThatThrownBy(() -> PaymentRequest.create(new PaymentRequest.CreateParams(
                "merch-1", "acc-foreign-fraud", registeredAccounts,
                new PaymentRequest.CreatedBy(Role.CASHIER, "cashier-1"), PaymentMode.CART,
                List.of(new PaymentRequest.ItemOrder("coffee", 2)), priceSource
        ))).isInstanceOf(IllegalArgumentException.class)
          .hasMessageContaining("Beneficiary lockdown");

        // INV-3: Item not in merchant catalog
        assertThatThrownBy(() -> PaymentRequest.create(new PaymentRequest.CreateParams(
                "merch-1", "acc-cbe-authorized", registeredAccounts,
                new PaymentRequest.CreatedBy(Role.CASHIER, "cashier-1"), PaymentMode.CART,
                List.of(new PaymentRequest.ItemOrder("unlisted-item", 1)), priceSource
        ))).isInstanceOf(IllegalArgumentException.class)
          .hasMessageContaining("Item not listed in merchant catalog");

        // Happy Path: 2 Coffee @ 40 + 1 Cake @ 75 = 155
        PaymentRequest pr = PaymentRequest.create(new PaymentRequest.CreateParams(
                "merch-1", "acc-cbe-authorized", registeredAccounts,
                new PaymentRequest.CreatedBy(Role.CASHIER, "cashier-1"), PaymentMode.CART,
                List.of(new PaymentRequest.ItemOrder("coffee", 2), new PaymentRequest.ItemOrder("cake", 1)), priceSource
        ));

        assertThat(pr.getStatus()).isEqualTo(PaymentStatus.DRAFT);
        assertThat(pr.getTotal()).isEqualTo(Money.of(155));
        assertThat(pr.getLines()).hasSize(2);
    }

    @Test
    @DisplayName("Payment FSM Lifecycle: Draft -> Pending Approval -> Issued -> Paid -> Settled")
    void testLifecycleTransitions() {
        Set<String> accounts = Set.of("acc-1");
        PaymentRequest pr = PaymentRequest.create(new PaymentRequest.CreateParams(
                "merch-1", "acc-1", accounts,
                new PaymentRequest.CreatedBy(Role.CASHIER, "cashier-1"), PaymentMode.CART,
                List.of(new PaymentRequest.ItemOrder("coffee", 1)), priceSource
        ));

        // Submit
        pr.submitForApproval();
        assertThat(pr.getStatus()).isEqualTo(PaymentStatus.PENDING_APPROVAL);

        // Approve
        Instant expiry = Instant.now().plusSeconds(300);
        PaymentRequest.SignedQR qr = new PaymentRequest.SignedQR("signed-token-123", expiry);
        pr.approve(Role.MERCHANT, qr);
        assertThat(pr.getStatus()).isEqualTo(PaymentStatus.ISSUED);
        assertThat(pr.getQr()).isEqualTo(qr);

        // Mark Paid
        pr.markPaid("user-payer-1", "bank-acc-1", Instant.now());
        assertThat(pr.getStatus()).isEqualTo(PaymentStatus.PAID);
        assertThat(pr.getPaidBy()).isNotNull();
        assertThat(pr.getPaidBy().payerId()).isEqualTo("user-payer-1");

        // Mark Settled
        pr.markSettled();
        assertThat(pr.getStatus()).isEqualTo(PaymentStatus.SETTLED);
    }

    @Test
    @DisplayName("Expired QR token cannot be paid")
    void testExpiredPaymentRejected() {
        Set<String> accounts = Set.of("acc-1");
        PaymentRequest pr = PaymentRequest.create(new PaymentRequest.CreateParams(
                "merch-1", "acc-1", accounts,
                new PaymentRequest.CreatedBy(Role.MERCHANT, "owner-1"), PaymentMode.CART,
                List.of(new PaymentRequest.ItemOrder("coffee", 1)), priceSource
        ));

        Instant pastExpiry = Instant.now().minusSeconds(60);
        pr.issueWithoutApproval(new PaymentRequest.SignedQR("expired-token", pastExpiry), false);
        assertThat(pr.getStatus()).isEqualTo(PaymentStatus.ISSUED);

        assertThatThrownBy(() -> pr.markPaid("user-payer-1", "bank-acc-1", Instant.now()))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Payment code expired");

        assertThat(pr.getStatus()).isEqualTo(PaymentStatus.EXPIRED);
    }
}
