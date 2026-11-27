package com.finsync.balance.service;

import com.finsync.balance.domain.*;
import com.finsync.balance.infra.InMemoryBalanceRail;
import com.finsync.common.domain.Money;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class BalanceServiceTest {

    private InMemoryBalanceRail rail;
    private BalanceService service;

    @BeforeEach
    void setUp() {
        rail = new InMemoryBalanceRail();
        service = new BalanceService(rail);
    }

    @Test
    @DisplayName("TopUp locks funds at bank and updates available balance")
    void testTopUpSuccess() {
        TopUp t = service.topUp("usr-1", "acc-cbe", "REF-001", Money.of(1000.0));
        assertThat(t.getStatus()).isEqualTo(TopUp.Status.LOCKED);
        assertThat(t.getLockId()).isNotNull();

        BalanceAccount acct = service.account("usr-1");
        assertThat(acct.getTotal()).isEqualTo(Money.of(1000.0));
        assertThat(acct.getAvailable()).isEqualTo(Money.of(1000.0));
        assertThat(acct.getReserved()).isEqualTo(Money.ZERO);
    }

    @Test
    @DisplayName("Reserve sets aside funds for order without decreasing total")
    void testReserveFunds() {
        service.topUp("usr-1", "acc-cbe", "REF-001", Money.of(1000.0));
        BalanceReserve r = service.reserveForOrder("usr-1", "ord-1", Money.of(350.0));

        BalanceAccount acct = service.account("usr-1");
        assertThat(r.getStatus()).isEqualTo(BalanceReserve.Status.HELD);
        assertThat(acct.getTotal()).isEqualTo(Money.of(1000.0));
        assertThat(acct.getReserved()).isEqualTo(Money.of(350.0));
        assertThat(acct.getAvailable()).isEqualTo(Money.of(650.0));
    }

    @Test
    @DisplayName("Cannot reserve more than available balance")
    void testReserveExceedsAvailable() {
        service.topUp("usr-1", "acc-cbe", "REF-001", Money.of(200.0));
        assertThatThrownBy(() -> service.reserveForOrder("usr-1", "ord-2", Money.of(250.0)))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Not enough available balance");
    }

    @Test
    @DisplayName("Payment from balance draws from bank locks oldest first")
    void testMultiLockDistributionAndPayment() {
        service.topUp("usr-1", "acc-cbe", "REF-001", Money.of(300.0));
        service.topUp("usr-1", "acc-dashen", "REF-002", Money.of(500.0));

        BalanceAccount acct = service.account("usr-1");
        assertThat(acct.getTotal()).isEqualTo(Money.of(800.0));

        List<BalanceSplit> splits = List.of(
                new BalanceSplit("merch-acc-1", Money.of(400.0), "Item purchase")
        );
        SettleOutcome outcome = service.payFromBalance("usr-1", splits);
        assertThat(outcome.ok()).isTrue();
        assertThat(acct.getTotal()).isEqualTo(Money.of(400.0));
        assertThat(acct.getLocks().get(0).getRemaining()).isEqualTo(Money.ZERO);
        assertThat(acct.getLocks().get(1).getRemaining()).isEqualTo(Money.of(400.0));
    }

    @Test
    @DisplayName("Delivery reserve payout settles exact reserve amount")
    void testPayReservePayout() {
        service.topUp("usr-1", "acc-cbe", "REF-001", Money.of(500.0));
        BalanceReserve r = service.reserveForOrder("usr-1", "ord-10", Money.of(360.0));

        List<BalanceSplit> splits = List.of(
                new BalanceSplit("merch-1", Money.of(300.0), "item"),
                new BalanceSplit("courier-1", Money.of(50.0), "delivery"),
                new BalanceSplit("platform-1", Money.of(10.0), "fee")
        );
        SettleOutcome outcome = service.payReserve("usr-1", r.getReserveId(), splits);
        assertThat(outcome.ok()).isTrue();

        BalanceAccount acct = service.account("usr-1");
        assertThat(r.getStatus()).isEqualTo(BalanceReserve.Status.PAID);
        assertThat(acct.getTotal()).isEqualTo(Money.of(140.0));
        assertThat(acct.getReserved()).isEqualTo(Money.ZERO);
        assertThat(acct.getAvailable()).isEqualTo(Money.of(140.0));
    }

    @Test
    @DisplayName("Daily reconciliation verifies local records against bank status")
    void testDailyReconciliation() {
        service.topUp("usr-1", "acc-cbe", "REF-001", Money.of(500.0));
        List<Mismatch> mismatches = service.reconcile("usr-1");
        assertThat(mismatches).isEmpty();
    }
}
