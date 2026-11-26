package com.finsync.crypto;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.X509EncodedKeySpec;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Objects;

/**
 * Service for issuing and verifying Asymmetric NIST P-256 (secp256r1) ECDSA QR Tokens (INV-4).
 * Fully compatible with Flutter AsymmetricQRVerifier offline mobile verification.
 */
public class AsymmetricQRTokenService {

    private static final String EC_ALGORITHM = "EC";
    private static final String CURVE_NAME = "secp256r1";
    private static final String SIGNATURE_ALGORITHM = "SHA256withECDSA";

    private final PrivateKey privateKey;
    private final PublicKey publicKey;
    private final ObjectMapper objectMapper;

    public record SignedToken(String token, Instant expiresAt) {}

    public sealed interface ValidationResult {
        record Success(TokenPayload payload) implements ValidationResult {}
        record Failure(String reason, TokenPayload payload) implements ValidationResult {}
    }

    public AsymmetricQRTokenService(PrivateKey privateKey, PublicKey publicKey) {
        this.privateKey = privateKey;
        this.publicKey = Objects.requireNonNull(publicKey, "publicKey must not be null");
        this.objectMapper = new ObjectMapper();
    }

    public AsymmetricQRTokenService(KeyPair keyPair) {
        this(keyPair.getPrivate(), keyPair.getPublic());
    }

    public PublicKey getPublicKey() {
        return publicKey;
    }

    /**
     * Generates a new NIST P-256 (secp256r1) KeyPair.
     */
    public static KeyPair generateKeyPair() {
        try {
            KeyPairGenerator kpg = KeyPairGenerator.getInstance(EC_ALGORITHM);
            kpg.initialize(new ECGenParameterSpec(CURVE_NAME), new SecureRandom());
            return kpg.generateKeyPair();
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("Failed to generate EC secp256r1 keypair", e);
        }
    }

    /**
     * Exports a public key to SPKI PEM format.
     */
    public static String exportPublicKeyToPem(PublicKey key) {
        String base64 = Base64.getEncoder().encodeToString(key.getEncoded());
        return "-----BEGIN PUBLIC KEY-----\n" +
                base64.replaceAll("(.{64})", "$1\n").trim() +
                "\n-----END PUBLIC KEY-----";
    }

    /**
     * Imports a public key from SPKI PEM format.
     */
    public static PublicKey importPublicKeyFromPem(String pem) {
        try {
            String clean = pem
                    .replace("-----BEGIN PUBLIC KEY-----", "")
                    .replace("-----END PUBLIC KEY-----", "")
                    .replaceAll("\\s+", "");
            byte[] encoded = Base64.getDecoder().decode(clean);
            KeyFactory kf = KeyFactory.getInstance(EC_ALGORITHM);
            return kf.generatePublic(new X509EncodedKeySpec(encoded));
        } catch (GeneralSecurityException e) {
            throw new IllegalArgumentException("Invalid SPKI public key PEM", e);
        }
    }

    /**
     * Issues an asymmetric single-use PAYMENT token.
     */
    public SignedToken issuePaymentToken(String paymentId, String merchantId, long ttlSeconds, Instant now) {
        if (privateKey == null) {
            throw new IllegalStateException("Cannot issue tokens without private key");
        }
        long iat = now.getEpochSecond();
        long exp = iat + ttlSeconds;
        byte[] nonceBytes = new byte[12];
        new SecureRandom().nextBytes(nonceBytes);
        String nonce = HexFormat.of().formatHex(nonceBytes);

        TokenPayload payload = new TokenPayload("PAYMENT", paymentId, merchantId, nonce, iat, exp);
        String token = pack(payload);
        return new SignedToken(token, Instant.ofEpochSecond(exp));
    }

    /**
     * Issues an asymmetric reusable ITEM shelf tag token.
     */
    public String issueItemToken(String itemId, String merchantId, Instant now) {
        if (privateKey == null) {
            throw new IllegalStateException("Cannot issue tokens without private key");
        }
        long iat = now.getEpochSecond();
        TokenPayload payload = new TokenPayload("ITEM", itemId, merchantId, "item", iat, null);
        return pack(payload);
    }

    private String pack(TokenPayload payload) {
        try {
            String json = objectMapper.writeValueAsString(payload);
            String payloadBase64 = Base64.getUrlEncoder().withoutPadding().encodeToString(json.getBytes(StandardCharsets.UTF_8));
            byte[] sigBytes = sign(payloadBase64.getBytes(StandardCharsets.UTF_8));
            String sigBase64 = Base64.getUrlEncoder().withoutPadding().encodeToString(sigBytes);
            return payloadBase64 + "." + sigBase64;
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Failed to serialize token payload", e);
        }
    }

    private byte[] sign(byte[] data) {
        try {
            Signature ecdsa = Signature.getInstance(SIGNATURE_ALGORITHM);
            ecdsa.initSign(privateKey);
            ecdsa.update(data);
            return ecdsa.sign();
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("Failed to sign token with ECDSA", e);
        }
    }

    /**
     * Validates a token string against the public key, format, expiration, and payload integrity.
     */
    public ValidationResult verifyToken(String token, Instant now) {
        String[] parts = token.split("\\.");
        if (parts.length != 2) {
            return new ValidationResult.Failure("MALFORMED", null);
        }

        String payloadStr = parts[0];
        String signatureStr = parts[1];

        TokenPayload payload;
        try {
            byte[] payloadBytes = Base64.getUrlDecoder().decode(payloadStr);
            payload = objectMapper.readValue(payloadBytes, TokenPayload.class);
        } catch (Exception e) {
            return new ValidationResult.Failure("MALFORMED", null);
        }

        // 1. Verify expiration
        if (payload.isExpired(now)) {
            return new ValidationResult.Failure("EXPIRED", payload);
        }

        // 2. Cryptographic ECDSA signature verification
        try {
            byte[] sigBytes = Base64.getUrlDecoder().decode(signatureStr);
            Signature ecdsa = Signature.getInstance(SIGNATURE_ALGORITHM);
            ecdsa.initVerify(publicKey);
            ecdsa.update(payloadStr.getBytes(StandardCharsets.UTF_8));
            boolean valid = ecdsa.verify(sigBytes);

            if (!valid) {
                return new ValidationResult.Failure("BAD_SIGNATURE", payload);
            }

            return new ValidationResult.Success(payload);
        } catch (Exception e) {
            return new ValidationResult.Failure("BAD_SIGNATURE", payload);
        }
    }
}
