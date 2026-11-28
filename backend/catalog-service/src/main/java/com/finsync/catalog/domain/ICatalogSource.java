package com.finsync.catalog.domain;

import com.finsync.common.domain.Money;

import java.util.List;
import java.util.Optional;

public interface ICatalogSource {
    Optional<CatalogItem> getItem(String id);
    Money getItemPrice(String id);
    List<CatalogItem> getMerchantItems(String merchantId);
    List<CatalogItem> search(String query, ItemCategory category);
    CatalogItem saveItem(CatalogItemRequest request);
}
