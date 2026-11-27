package com.finsync.delivery.domain;

public record Place(String area, String address, String phone) {
    public Place {
        if (area == null || area.isBlank()) {
            throw new IllegalArgumentException("area cannot be null or blank");
        }
        if (address == null || address.isBlank()) {
            throw new IllegalArgumentException("address cannot be null or blank");
        }
    }

    public Place anonymized() {
        return new Place(this.area, "Shown after dispatch", "");
    }
}
