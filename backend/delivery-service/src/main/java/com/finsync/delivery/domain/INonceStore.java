package com.finsync.delivery.domain;

public interface INonceStore {
    boolean consume(String nonce);
}
