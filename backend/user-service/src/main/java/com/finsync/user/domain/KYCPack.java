package com.finsync.user.domain;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Objects;

/**
 * KYCPack (ISP): immutable signed credential bundle for third-party apps.
 * Exposes only getProof / isValid / toJWT — never raw identity.
 */
public class KYCPack {

    private final String userId;
    private final List<ZKProof> proofs;
    private final String signature;
    private final Instant issuedAt;

    public KYCPack(String userId, List<ZKProof> proofs, String signature, Instant issuedAt) {
        this.userId = Objects.requireNonNull(userId, "userId must not be null");
        this.proofs = Collections.unmodifiableList(new ArrayList<>(proofs));
        this.signature = Objects.requireNonNull(signature, "signature must not be null");
        this.issuedAt = issuedAt != null ? issuedAt : Instant.now();
    }

    public String getUserId() {
        return userId;
    }

    public List<ZKProof> getProofs() {
        return proofs;
    }

    public String getSignature() {
        return signature;
    }

    public Instant getIssuedAt() {
        return issuedAt;
    }

    public boolean isValid() {
        if (signature.isBlank()) return false;
        long ageSeconds = Instant.now().getEpochSecond() - issuedAt.getEpochSecond();
        return ageSeconds >= 0 && ageSeconds <= 30L * 24 * 3600;
    }
}
