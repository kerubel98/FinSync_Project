package com.finsync.delivery.domain;

import com.fasterxml.jackson.databind.ObjectMapper;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;

public class DeliveryQR {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final SecureRandom RANDOM = new SecureRandom();

    private final String secret;
    private final INonceStore nonces;

    public DeliveryQR(String secret, INonceStore nonces) {
        this.secret = secret;
        this.nonces = nonces;
    }

    public record DeliveryPayload(String oid, String n, long iat, long exp) {}

    public record VerificationResult(boolean ok, DeliveryPayload payload, String reason) {
        public static VerificationResult success(DeliveryPayload payload) {
            return new VerificationResult(true, payload, null);
        }

        public static VerificationResult failure(String reason) {
            return new VerificationResult(false, null, reason);
        }
    }

    private String sign(String data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            byte[] signature = mac.doFinal(data.getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(signature);
        } catch (Exception e) {
            throw new RuntimeException("Error signing DeliveryQR", e);
        }
    }

    public String issue(String orderId, long ttlSeconds, Instant now) {
        try {
            long iat = now.getEpochSecond();
            long exp = iat + ttlSeconds;
            byte[] nonceBytes = new byte[12];
            RANDOM.nextBytes(nonceBytes);
            String nonce = HexFormat.of().formatHex(nonceBytes);

            DeliveryPayload payload = new DeliveryPayload(orderId, nonce, iat, exp);
            byte[] jsonBytes = MAPPER.writeValueAsBytes(payload);
            String body = Base64.getUrlEncoder().withoutPadding().encodeToString(jsonBytes);
            String signature = sign(body);
            return body + "." + signature;
        } catch (Exception e) {
            throw new RuntimeException("Failed to issue DeliveryQR token", e);
        }
    }

    public String issue(String orderId) {
        return issue(orderId, 24 * 3600, Instant.now());
    }

    public VerificationResult verify(String token, Instant now) {
        if (token == null || !token.contains(".")) {
            return VerificationResult.failure("MALFORMED");
        }
        String[] parts = token.split("\\.");
        if (parts.length != 2) {
            return VerificationResult.failure("MALFORMED");
        }

        String body = parts[0];
        String signature = parts[1];
        String expectedSig = sign(body);

        byte[] sigBytes = signature.getBytes(StandardCharsets.UTF_8);
        byte[] expectedBytes = expectedSig.getBytes(StandardCharsets.UTF_8);

        if (!MessageDigest.isEqual(sigBytes, expectedBytes)) {
            return VerificationResult.failure("BAD_SIGNATURE");
        }

        try {
            byte[] jsonBytes = Base64.getUrlDecoder().decode(body);
            DeliveryPayload payload = MAPPER.readValue(jsonBytes, DeliveryPayload.class);
            if (now.getEpochSecond() > payload.exp()) {
                return VerificationResult.failure("EXPIRED");
            }
            return VerificationResult.success(payload);
        } catch (Exception e) {
            return VerificationResult.failure("MALFORMED");
        }
    }

    public boolean use(DeliveryPayload payload) {
        return nonces.consume(payload.n());
    }
}
