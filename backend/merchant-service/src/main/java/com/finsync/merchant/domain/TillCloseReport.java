package com.finsync.merchant.domain;

import com.finsync.common.domain.Money;

import java.time.Instant;

public record TillCloseReport(
        String sessionId,
        String merchantId,
        String cashierId,
        String registerId,
        Money openingFloat,
        Money cashSales,
        Money qrSales,
        Money cashDrops,
        Money expectedCash,
        Money countedCash,
        Money cashVariance,
        TillSessionStatus status,
        Instant openedAt,
        Instant closedAt,
        String closingNotes
) {}
