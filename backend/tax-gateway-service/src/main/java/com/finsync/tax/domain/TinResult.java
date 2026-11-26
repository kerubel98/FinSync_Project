package com.finsync.tax.domain;

public record TinResult(boolean valid, String legalName) {
    public static TinResult valid(String legalName) {
        return new TinResult(true, legalName);
    }

    public static TinResult invalid() {
        return new TinResult(false, null);
    }
}
