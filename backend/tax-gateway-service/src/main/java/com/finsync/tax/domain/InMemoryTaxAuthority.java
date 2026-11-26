package com.finsync.tax.domain;

import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

public class InMemoryTaxAuthority implements ITaxAuthority {
    private final Map<String, String> registeredTins = new ConcurrentHashMap<>();
    private final List<SaleReport> recordedSales = new CopyOnWriteArrayList<>();
    private final List<TaxNotice> issuedNotices = new CopyOnWriteArrayList<>();

    public InMemoryTaxAuthority(Map<String, String> initialTins) {
        if (initialTins != null) {
            registeredTins.putAll(initialTins);
        }
    }

    public InMemoryTaxAuthority() {
        this(Map.of(
                "TIN-ETH-CBE", "Commercial Bank of Ethiopia Commercial Division",
                "TIN-10023456", "Addis Supermarket PLC",
                "TIN-COMMERCE-2026", "Ethiopian Coffee & Grain Exporters Ltd"
        ));
    }

    @Override
    public TinResult verifyTin(String tin) {
        if (tin == null || tin.isBlank()) return TinResult.invalid();
        String legalName = registeredTins.get(tin);
        if (legalName != null) {
            return TinResult.valid(legalName);
        }
        return TinResult.invalid();
    }

    @Override
    public void reportSale(SaleReport sale) {
        if (sale != null) {
            recordedSales.add(sale);
        }
    }

    public void addNotice(TaxNotice notice) {
        if (notice != null) {
            issuedNotices.add(notice);
        }
    }

    @Override
    public List<TaxNotice> fetchNotices(String tin) {
        if (tin == null || tin.isBlank()) return List.of();
        return issuedNotices.stream()
                .filter(n -> tin.equals(n.merchantTin()))
                .toList();
    }

    public List<SaleReport> getRecordedSales() {
        return List.copyOf(recordedSales);
    }
}
