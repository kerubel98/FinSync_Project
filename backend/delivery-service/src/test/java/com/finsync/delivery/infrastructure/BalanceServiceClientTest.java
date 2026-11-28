package com.finsync.delivery.infrastructure;

import com.finsync.common.domain.Money;
import com.finsync.delivery.domain.Split;
import org.junit.jupiter.api.Test;
import org.springframework.boot.web.client.RestTemplateBuilder;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class BalanceServiceClientTest {

    @Test
    void reserveFailsClosedWhenBalanceServiceUnreachable() {
        BalanceServiceClient client = new BalanceServiceClient(new RestTemplateBuilder(), "http://127.0.0.1:19999");
        var res = client.reserve("user-1", "order-1", Money.of("100.00"));
        assertFalse(res.ok());
        assertNull(res.reserveId());
        assertNotNull(res.reason());
    }

    @Test
    void settleFailsClosedWhenBalanceServiceUnreachable() {
        BalanceServiceClient client = new BalanceServiceClient(new RestTemplateBuilder(), "http://127.0.0.1:19999");
        var res = client.settleReserve("user-1", "res-1", List.of(new Split("merch-1", Money.of("100.00"), "items")));
        assertFalse(res.ok());
        assertNotNull(res.reason());
    }
}
