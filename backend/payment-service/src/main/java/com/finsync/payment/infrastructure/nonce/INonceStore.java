package com.finsync.payment.infrastructure.nonce;

public interface INonceStore {
    boolean consume(String nonce, long ttlSeconds);
    default boolean consume(String nonce) {
        return consume(nonce, 900);
    }
}
