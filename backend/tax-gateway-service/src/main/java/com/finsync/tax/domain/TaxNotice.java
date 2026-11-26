package com.finsync.tax.domain;

import com.finsync.common.domain.Money;

public record TaxNotice(
        String merchantTin,
        String period,
        Money amountDue,
        String message
) {
}
