package com.finsync.delivery.ports;

import com.finsync.common.domain.Money;
import com.finsync.delivery.domain.Split;

import java.util.List;

public interface IBalanceServiceClient {
    record ReserveResult(boolean ok, String reserveId, String reason) {}
    record SettleResult(boolean ok, String settlementId, String reason) {}

    ReserveResult reserve(String userId, String orderId, Money amount);
    SettleResult settleReserve(String userId, String reserveId, List<Split> splits);
    void releaseReserve(String userId, String reserveId);
}
