package com.finsync.merchant.domain;

import com.finsync.common.domain.Money;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Objects;

/**
 * InventoryItem (SRP): name, live price, stock and pictures (INV-3).
 * The source of truth for every payment price.
 */
public class InventoryItem {

    public record PriceChange(Instant at, String by, Money from, Money to) {}

    private final String itemId;
    private final String merchantId;
    private String name;
    private Money price;
    private int stock;
    private final List<PriceChange> priceHistory;

    public InventoryItem(String itemId, String merchantId, String name, Money price, int stock) {
        this.itemId = Objects.requireNonNull(itemId, "itemId must not be null");
        this.merchantId = Objects.requireNonNull(merchantId, "merchantId must not be null");
        this.name = Objects.requireNonNull(name, "name must not be null");
        this.price = Objects.requireNonNull(price, "price must not be null");
        if (!price.isPositive()) {
            throw new IllegalArgumentException("Price must be positive");
        }
        this.stock = stock;
        this.priceHistory = new ArrayList<>();
    }

    public String getItemId() {
        return itemId;
    }

    public String getMerchantId() {
        return merchantId;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = Objects.requireNonNull(name, "name must not be null");
    }

    public Money getCurrentPrice() {
        return price;
    }

    public void setPrice(Money newPrice, String by) {
        Objects.requireNonNull(newPrice, "newPrice must not be null");
        if (!newPrice.isPositive()) {
            throw new IllegalArgumentException("Price must be positive");
        }
        this.priceHistory.add(new PriceChange(Instant.now(), by, this.price, newPrice));
        this.price = newPrice;
    }

    public int getStock() {
        return stock;
    }

    public void setStock(int stock) {
        this.stock = stock;
    }

    public List<PriceChange> getPriceHistory() {
        return Collections.unmodifiableList(priceHistory);
    }
}
