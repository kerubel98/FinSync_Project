package com.finsync.catalog.domain;

import com.finsync.common.domain.Money;

import java.time.Instant;

public record CatalogItem(
        String id,
        String merchantId,
        String name,
        String description,
        Money price,
        ItemCategory category,
        int stockQuantity,
        boolean inStock,
        String imageUrl,
        Instant createdAt
) {}
