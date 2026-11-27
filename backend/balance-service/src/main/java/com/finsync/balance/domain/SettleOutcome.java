package com.finsync.balance.domain;

public record SettleOutcome(boolean ok, String reason, boolean partial) {
    public static SettleOutcome success() { return new SettleOutcome(true, null, false); }
    public static SettleOutcome failure(String reason, boolean partial) { return new SettleOutcome(false, reason, partial); }
}
