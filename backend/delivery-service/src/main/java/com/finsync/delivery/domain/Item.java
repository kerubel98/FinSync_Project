package com.finsync.delivery.domain;

public record Item(String name, double weightKg, String pictureRef) {
    public Item {
        if (name == null || name.isBlank()) {
            throw new IllegalArgumentException("item name cannot be null or blank");
        }
        if (weightKg < 0) {
            throw new IllegalArgumentException("weight cannot be negative");
        }
    }
}
