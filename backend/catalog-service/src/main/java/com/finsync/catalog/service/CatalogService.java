package com.finsync.catalog.service;

import com.finsync.catalog.domain.*;
import com.finsync.common.domain.Money;
import com.finsync.common.exception.InvariantViolationException;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class CatalogService implements ICatalogSource {

    private final Map<String, CatalogItem> itemStore = new ConcurrentHashMap<>();

    @Override
    public Optional<CatalogItem> getItem(String id) {
        return Optional.ofNullable(itemStore.get(id));
    }

    @Override
    public Money getItemPrice(String id) {
        CatalogItem item = itemStore.get(id);
        if (item == null) {
            throw new InvariantViolationException("INV-3 Authority of Price Violation: Item ID " + id + " not found in catalog");
        }
        return item.price();
    }

    @Override
    public List<CatalogItem> getMerchantItems(String merchantId) {
        return itemStore.values().stream()
                .filter(item -> item.merchantId().equalsIgnoreCase(merchantId))
                .toList();
    }

    @Override
    public List<CatalogItem> search(String query, ItemCategory category) {
        String q = query != null ? query.toLowerCase().trim() : "";
        return itemStore.values().stream()
                .filter(item -> category == null || item.category() == category)
                .filter(item -> q.isEmpty() ||
                        item.name().toLowerCase().contains(q) ||
                        (item.description() != null && item.description().toLowerCase().contains(q)))
                .toList();
    }

    @Override
    public CatalogItem saveItem(CatalogItemRequest request) {
        String id = "item-" + UUID.randomUUID().toString().substring(0, 8);
        CatalogItem item = new CatalogItem(
                id,
                request.merchantId(),
                request.name(),
                request.description(),
                request.price(),
                request.category(),
                request.stockQuantity(),
                request.stockQuantity() > 0,
                request.imageUrl(),
                Instant.now()
        );
        itemStore.put(id, item);
        return item;
    }
}
