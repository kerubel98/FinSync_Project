package com.finsync.crypto;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.HexFormat;
import java.util.Objects;

/**
 * AES-256-GCM authenticated encryption/decryption for sensitive at-rest tokens (e.g. ConnectedAccount).
 * Matches the TypeScript format: ivHex:tagHex:encHex
 */
public final class AESGCMCrypto {

    private static final String CIPHER_ALGORITHM = "AES/GCM/NoPadding";
    private static final int GCM_TAG_LENGTH_BITS = 128;
    private static final int GCM_TAG_LENGTH_BYTES = 16;
    private static final int IV_LENGTH_BYTES = 12;

    private AESGCMCrypto() {}

    private static SecretKeySpec deriveKey(String secret) {
        try {
            MessageDigest sha256 = MessageDigest.getInstance("SHA-256");
            byte[] keyBytes = sha256.digest(secret.getBytes(StandardCharsets.UTF_8));
            return new SecretKeySpec(keyBytes, "AES");
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 not supported by JVM", e);
        }
    }

    /**
     * Encrypts plaintext using AES-256-GCM and formats as ivHex:tagHex:encHex.
     */
    public static String encrypt(String plaintext, String encryptionSecret) {
        Objects.requireNonNull(plaintext, "plaintext must not be null");
        Objects.requireNonNull(encryptionSecret, "encryptionSecret must not be null");

        try {
            byte[] iv = new byte[IV_LENGTH_BYTES];
            new SecureRandom().nextBytes(iv);

            Cipher cipher = Cipher.getInstance(CIPHER_ALGORITHM);
            cipher.init(Cipher.ENCRYPT_MODE, deriveKey(encryptionSecret), new GCMParameterSpec(GCM_TAG_LENGTH_BITS, iv));

            byte[] cipherAndTag = cipher.doFinal(plaintext.getBytes(StandardCharsets.UTF_8));
            // Java GCM appends the 16-byte auth tag at the end: [ciphertext ... tag(16 bytes)]
            int encLength = cipherAndTag.length - GCM_TAG_LENGTH_BYTES;
            byte[] enc = Arrays.copyOfRange(cipherAndTag, 0, encLength);
            byte[] tag = Arrays.copyOfRange(cipherAndTag, encLength, cipherAndTag.length);

            HexFormat hex = HexFormat.of();
            return hex.formatHex(iv) + ":" + hex.formatHex(tag) + ":" + hex.formatHex(enc);
        } catch (Exception e) {
            throw new IllegalStateException("Failed to encrypt using AES-256-GCM", e);
        }
    }

    /**
     * Decrypts an ivHex:tagHex:encHex string using AES-256-GCM.
     */
    public static String decrypt(String encryptedToken, String encryptionSecret) {
        Objects.requireNonNull(encryptedToken, "encryptedToken must not be null");
        Objects.requireNonNull(encryptionSecret, "encryptionSecret must not be null");

        String[] parts = encryptedToken.split(":");
        if (parts.length != 3) {
            throw new IllegalArgumentException("Malformed encrypted token: expected iv:tag:enc");
        }

        try {
            HexFormat hex = HexFormat.of();
            byte[] iv = hex.parseHex(parts[0]);
            byte[] tag = hex.parseHex(parts[1]);
            byte[] enc = hex.parseHex(parts[2]);

            // Reconstruct Java GCM buffer: [enc ... tag]
            byte[] cipherAndTag = new byte[enc.length + tag.length];
            System.arraycopy(enc, 0, cipherAndTag, 0, enc.length);
            System.arraycopy(tag, 0, cipherAndTag, enc.length, tag.length);

            Cipher cipher = Cipher.getInstance(CIPHER_ALGORITHM);
            cipher.init(Cipher.DECRYPT_MODE, deriveKey(encryptionSecret), new GCMParameterSpec(GCM_TAG_LENGTH_BITS, iv));

            byte[] plainBytes = cipher.doFinal(cipherAndTag);
            return new String(plainBytes, StandardCharsets.UTF_8);
        } catch (Exception e) {
            throw new IllegalStateException("Failed to decrypt AES-256-GCM token", e);
        }
    }
}
