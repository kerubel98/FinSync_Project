package com.finsync.tax.domain;

import com.finsync.common.domain.Money;
import java.time.Instant;

public record SaleReport(
        String merchantTin,
        String paymentId,
        Money amount,
        Instant at,
        int itemCount
) {
}
