package com.finsync.tax.domain;

import com.finsync.common.domain.Money;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class TaxAuthorityTest {

    @Test
    void testVerifyKnownAndUnknownTins() {
        InMemoryTaxAuthority auth = new InMemoryTaxAuthority(Map.of("TIN-1", "Test Merchant PLC"));

        TinResult valid = auth.verifyTin("TIN-1");
        assertTrue(valid.valid());
        assertEquals("Test Merchant PLC", valid.legalName());

        TinResult invalid = auth.verifyTin("UNKNOWN");
        assertFalse(invalid.valid());
    }

    @Test
    void testRecordSaleAndNotices() {
        InMemoryTaxAuthority auth = new InMemoryTaxAuthority();
        SaleReport sale = new SaleReport("TIN-1", "pay-100", Money.of("500.00"), Instant.now(), 2);
        auth.reportSale(sale);

        assertEquals(1, auth.getRecordedSales().size());
        assertEquals(Money.of("500.00"), auth.getRecordedSales().getFirst().amount());

        auth.addNotice(new TaxNotice("TIN-1", "2026-11", Money.of("75.00"), "VAT Assessment"));
        List<TaxNotice> notices = auth.fetchNotices("TIN-1");
        assertEquals(1, notices.size());
        assertEquals("VAT Assessment", notices.getFirst().message());

        List<TaxNotice> emptyNotices = auth.fetchNotices("TIN-2");
        assertTrue(emptyNotices.isEmpty());
    }
}
