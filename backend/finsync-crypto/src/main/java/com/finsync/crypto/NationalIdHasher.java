package com.finsync.crypto;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Objects;

/**
 * Peppered National ID Hasher (AUD-PLAT-013).
 * Hashes National IDs using HMAC-SHA256 with a KMS/env secret pepper before database persistence.
 */
public final class NationalIdHasher {

    private static final String HMAC_SHA256 = "HmacSHA256";
    private static final String SHA256 = "SHA-256";

    private NationalIdHasher() {}

    /**
     * Hashes the national ID using HMAC-SHA256 with pepper if provided, or fallback SHA-256.
     */
    public static String hash(String nationalId, String pepper) {
        Objects.requireNonNull(nationalId, "nationalId must not be null");
        try {
            if (pepper != null && !pepper.isBlank()) {
                Mac mac = Mac.getInstance(HMAC_SHA256);
                mac.init(new SecretKeySpec(pepper.getBytes(StandardCharsets.UTF_8), HMAC_SHA256));
                byte[] hashBytes = mac.doFinal(nationalId.getBytes(StandardCharsets.UTF_8));
                return HexFormat.of().formatHex(hashBytes);
            } else {
                MessageDigest sha256 = MessageDigest.getInstance(SHA256);
                byte[] hashBytes = sha256.digest(nationalId.getBytes(StandardCharsets.UTF_8));
                return HexFormat.of().formatHex(hashBytes);
            }
        } catch (NoSuchAlgorithmException | java.security.InvalidKeyException e) {
            throw new IllegalStateException("Failed to hash national ID", e);
        }
    }
}
