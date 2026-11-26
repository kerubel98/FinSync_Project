package com.finsync.delivery.ports;

import com.finsync.common.domain.Money;
import com.finsync.delivery.domain.Split;

import java.time.Instant;
import java.util.List;

public interface IEscrowGatewayClient {
    record LockResult(String lockId, String status, String reason) {
        public static LockResult locked(String lockId) { return new LockResult(lockId, "LOCKED", null); }
        public static LockResult failed(String reason) { return new LockResult(null, "FAILED", reason); }
    }

    record RailResult(boolean ok, String reason, String railRef) {
        public static RailResult success(String railRef) { return new RailResult(true, null, railRef); }
        public static RailResult fail(String reason) { return new RailResult(false, reason, null); }
    }

    LockResult lockFunds(String from, Money amount, String reference, Instant expiresAt);
    void unlockFunds(String lockId);
    RailResult settleSplit(String lockId, List<Split> splits);
}
