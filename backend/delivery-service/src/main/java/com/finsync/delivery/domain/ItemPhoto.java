package com.finsync.delivery.domain;

import java.util.regex.Pattern;

public record ItemPhoto(String photoRef, String itemId) {
    private static final Pattern ITEM_ID_PATTERN = Pattern.compile("^[a-zA-Z0-9-]{1,12}$");

    public ItemPhoto {
        if (photoRef == null || photoRef.isBlank()) {
            throw new IllegalArgumentException("photoRef cannot be null or blank");
        }
        if (itemId == null || !ITEM_ID_PATTERN.matcher(itemId).matches()) {
            throw new IllegalArgumentException("itemId must be 1-12 alphanumeric characters or dashes: " + itemId);
        }
    }
}
