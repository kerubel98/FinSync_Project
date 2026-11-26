package com.finsync.delivery.domain;

import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

public class InMemoryNonceStore implements INonceStore {
    private final Set<String> seen = ConcurrentHashMap.newKeySet();

    @Override
    public boolean consume(String nonce) {
        return seen.add(nonce);
    }
}
