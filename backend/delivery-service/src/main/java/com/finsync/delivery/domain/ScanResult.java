package com.finsync.delivery.domain;

public record ScanResult(boolean ok, String reason) {
    public static ScanResult success() {
        return new ScanResult(true, null);
    }

    public static ScanResult failure(String reason) {
        return new ScanResult(false, reason);
    }
}
