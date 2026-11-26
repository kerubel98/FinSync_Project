package com.finsync.crypto;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class AESGCMCryptoTest {

    private static final String SECRET = "top-secret-aes-key-for-test-32b";
    private static final String PLAINTEXT = "ethswitch_conn_token_9837492837492834";

    @Test
    @DisplayName("Encrypt and Decrypt roundtrip using AES-256-GCM")
    void testEncryptDecryptRoundtrip() {
        String encrypted = AESGCMCrypto.encrypt(PLAINTEXT, SECRET);
        assertThat(encrypted).contains(":");
        String[] parts = encrypted.split(":");
        assertThat(parts).hasSize(3);
        assertThat(parts[0]).hasSize(24); // 12-byte IV in hex
        assertThat(parts[1]).hasSize(32); // 16-byte tag in hex

        String decrypted = AESGCMCrypto.decrypt(encrypted, SECRET);
        assertThat(decrypted).isEqualTo(PLAINTEXT);
    }

    @Test
    @DisplayName("Tampered ciphertext fails GCM authentication")
    void testTamperedCiphertext() {
        String encrypted = AESGCMCrypto.encrypt(PLAINTEXT, SECRET);
        String[] parts = encrypted.split(":");

        // Flip character in ciphertext part
        String tamperedEnc = parts[2].substring(0, parts[2].length() - 1) + (parts[2].endsWith("0") ? "1" : "0");
        String tampered = parts[0] + ":" + parts[1] + ":" + tamperedEnc;

        assertThatThrownBy(() -> AESGCMCrypto.decrypt(tampered, SECRET))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Failed to decrypt");
    }

    @Test
    @DisplayName("NationalIdHasher generates peppered HMAC-SHA256")
    void testNationalIdHasher() {
        String id = "ETH-192838491";
        String pepper = "kms-pepper-secret-2026";

        String hash1 = NationalIdHasher.hash(id, pepper);
        String hash2 = NationalIdHasher.hash(id, pepper);
        assertThat(hash1).isEqualTo(hash2);
        assertThat(hash1).hasSize(64); // SHA-256 hex length

        String unpeppered = NationalIdHasher.hash(id, null);
        assertThat(unpeppered).isNotEqualTo(hash1);
    }
}
