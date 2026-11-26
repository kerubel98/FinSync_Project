package com.finsync.delivery.infrastructure;

import com.finsync.common.domain.Money;
import com.finsync.delivery.domain.Split;
import com.finsync.delivery.ports.IEscrowGatewayClient;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Component
public class DefaultEscrowClient implements IEscrowGatewayClient {

    @Override
    public LockResult lockFunds(String from, Money amount, String reference, Instant expiresAt) {
        // Simulated sandbox / offline mode default fallback
        return LockResult.locked("lock-" + UUID.randomUUID());
    }

    @Override
    public void unlockFunds(String lockId) {
        // no-op for sandbox simulation
    }

    @Override
    public RailResult settleSplit(String lockId, List<Split> splits) {
        return RailResult.success("rail-settle-" + lockId);
    }
}
