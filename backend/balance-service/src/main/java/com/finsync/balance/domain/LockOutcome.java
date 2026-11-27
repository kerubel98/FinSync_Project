package com.finsync.balance.domain;

public record LockOutcome(String lockId, Status status, String reason) {
    public enum Status { LOCKED, FAILED }
    public static LockOutcome locked(String lockId) { return new LockOutcome(lockId, Status.LOCKED, null); }
    public static LockOutcome failed(String reason) { return new LockOutcome(null, Status.FAILED, reason); }
}
