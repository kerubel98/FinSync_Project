package com.finsync.catalog.domain;

import com.finsync.common.domain.Money;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

public record CatalogItemRequest(
        @NotBlank(message = "merchantId is required") String merchantId,
        @NotBlank(message = "name is required") String name,
        String description,
        @NotNull(message = "price is required") Money price,
        @NotNull(message = "category is required") ItemCategory category,
        @Min(value = 0, message = "stockQuantity cannot be negative") int stockQuantity,
        String imageUrl
) {}
