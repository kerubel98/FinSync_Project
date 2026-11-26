package com.finsync.payment.infrastructure.nonce;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Distributed Atomic Single-Use Nonce Store (INV-4).
 * Uses Redis SET key 1 EX ttl NX to atomically invalidate nonces, with an in-memory fallback.
 */
@Component
public class RedisNonceStore implements INonceStore {

    private final StringRedisTemplate redisTemplate;
    private final String keyPrefix;
    private final Map<String, Instant> fallbackStore = new ConcurrentHashMap<>();

    @Autowired(required = false)
    public RedisNonceStore(StringRedisTemplate redisTemplate) {
        this.redisTemplate = redisTemplate;
        this.keyPrefix = "finsync:nonce:";
    }

    public RedisNonceStore() {
        this(null);
    }

    @Override
    public boolean consume(String nonce, long ttlSeconds) {
        if (redisTemplate != null) {
            try {
                Boolean wasSet = redisTemplate.opsForValue()
                        .setIfAbsent(keyPrefix + nonce, "1", Duration.ofSeconds(ttlSeconds));
                return Boolean.TRUE.equals(wasSet);
            } catch (Exception ignored) {
                // Fall back to local memory if Redis is temporarily unavailable
            }
        }

        Instant now = Instant.now();
        Instant existingExp = fallbackStore.get(nonce);
        if (existingExp != null && existingExp.isAfter(now)) {
            return false; // Replayed token
        }
        fallbackStore.put(nonce, now.plusSeconds(ttlSeconds));
        return true;
    }
}
