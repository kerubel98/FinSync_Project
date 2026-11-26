package com.finsync.tax.domain;

import java.util.List;

public interface ITaxAuthority {
    TinResult verifyTin(String tin);
    void reportSale(SaleReport sale);
    List<TaxNotice> fetchNotices(String tin);
}
