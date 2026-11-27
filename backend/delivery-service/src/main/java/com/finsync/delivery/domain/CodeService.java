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

public class CodeService {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final SecureRandom RANDOM = new SecureRandom();

    private final String secret;
    private final INonceStore nonces;

    public CodeService(String secret, INonceStore nonces) {
        this.secret = secret;
        this.nonces = nonces;
    }

    public record CodePayload(String k, String oid, String by, String n, long iat, long exp) {}

    public record VerificationResult(boolean ok, CodePayload payload, String reason) {
        public static VerificationResult success(CodePayload payload) {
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
            throw new RuntimeException("Error signing code token", e);
        }
    }

    public String issue(String kind, String orderId, String by, long ttlSeconds, Instant now) {
        try {
            long iat = now.getEpochSecond();
            long exp = iat + ttlSeconds;
            byte[] nonceBytes = new byte[12];
            RANDOM.nextBytes(nonceBytes);
            String nonce = HexFormat.of().formatHex(nonceBytes);

            CodePayload payload = new CodePayload(kind, orderId, by, nonce, iat, exp);
            byte[] jsonBytes = MAPPER.writeValueAsBytes(payload);
            String body = Base64.getUrlEncoder().withoutPadding().encodeToString(jsonBytes);
            String signature = sign(body);
            return body + "." + signature;
        } catch (Exception e) {
            throw new RuntimeException("Failed to issue code token", e);
        }
    }

    public String issue(String kind, String orderId, String by) {
        return issue(kind, orderId, by, 3600, Instant.now());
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
            CodePayload payload = MAPPER.readValue(jsonBytes, CodePayload.class);
            if (now.getEpochSecond() > payload.exp()) {
                return VerificationResult.failure("EXPIRED");
            }
            return VerificationResult.success(payload);
        } catch (Exception e) {
            return VerificationResult.failure("MALFORMED");
        }
    }

    public boolean use(CodePayload payload) {
        return nonces.consume(payload.n());
    }
}
