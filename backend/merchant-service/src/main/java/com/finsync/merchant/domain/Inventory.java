package com.finsync.merchant.domain;

import com.finsync.common.domain.Money;

import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * In-memory / caching Inventory catalog (IPriceSource).
 */
public class Inventory {

    public record ItemPrice(String name, Money price) {}

    private final Map<String, InventoryItem> items = new ConcurrentHashMap<>();

    public void add(InventoryItem item) {
        items.put(item.getItemId(), item);
    }

    public Optional<ItemPrice> lookup(String merchantId, String itemId) {
        InventoryItem item = items.get(itemId);
        if (item != null && item.getMerchantId().equals(merchantId)) {
            return Optional.of(new ItemPrice(item.getName(), item.getCurrentPrice()));
        }
        return Optional.empty();
    }
}
