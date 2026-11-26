package com.finsync.crypto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;

import java.time.Instant;

/**
 * Embedded payload within a FinSync NIST P-256 QR token.
 * Serialized to JSON with compact single-letter keys matching mobile client specification.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record TokenPayload(
        @JsonProperty("k") String kind,
        @JsonProperty("ref") String ref,
        @JsonProperty("mid") String merchantId,
        @JsonProperty("n") String nonce,
        @JsonProperty("iat") long issuedAt,
        @JsonProperty("exp") Long expiresAt
) {
    public boolean isExpired(Instant now) {
        if (expiresAt == null) {
            return false;
        }
        return now.getEpochSecond() > expiresAt;
    }

    public boolean isValidPaymentToken(Instant now) {
        return "PAYMENT".equals(kind) && !isExpired(now);
    }
}
