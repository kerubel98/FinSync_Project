package com.finsync.crypto;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.security.KeyPair;
import java.security.PublicKey;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;

class AsymmetricQRTokenServiceTest {

    private KeyPair keyPair;
    private AsymmetricQRTokenService tokenService;

    @BeforeEach
    void setUp() {
        keyPair = AsymmetricQRTokenService.generateKeyPair();
        tokenService = new AsymmetricQRTokenService(keyPair);
    }

    @Test
    @DisplayName("NIST P-256 Key generation and SPKI PEM export/import roundtrip")
    void testKeyPemRoundtrip() {
        String pem = AsymmetricQRTokenService.exportPublicKeyToPem(keyPair.getPublic());
        assertThat(pem).startsWith("-----BEGIN PUBLIC KEY-----\n");
        assertThat(pem).endsWith("-----END PUBLIC KEY-----");

        PublicKey importedKey = AsymmetricQRTokenService.importPublicKeyFromPem(pem);
        assertThat(importedKey.getEncoded()).isEqualTo(keyPair.getPublic().getEncoded());
    }

    @Test
    @DisplayName("Issue and verify valid PAYMENT token")
    void testIssueAndVerifyPaymentToken() {
        Instant now = Instant.ofEpochSecond(Instant.now().getEpochSecond());
        var signed = tokenService.issuePaymentToken("pay-12345", "merch-987", 120, now);

        assertThat(signed.token()).contains(".");
        assertThat(signed.expiresAt()).isEqualTo(now.plusSeconds(120));

        var result = tokenService.verifyToken(signed.token(), now.plusSeconds(30));
        assertThat(result).isInstanceOf(AsymmetricQRTokenService.ValidationResult.Success.class);

        var success = (AsymmetricQRTokenService.ValidationResult.Success) result;
        assertThat(success.payload().kind()).isEqualTo("PAYMENT");
        assertThat(success.payload().ref()).isEqualTo("pay-12345");
        assertThat(success.payload().merchantId()).isEqualTo("merch-987");
        assertThat(success.payload().nonce()).hasSize(24);
    }

    @Test
    @DisplayName("Verify expired token is rejected with EXPIRED")
    void testExpiredToken() {
        Instant now = Instant.now();
        var signed = tokenService.issuePaymentToken("pay-12345", "merch-987", 60, now);

        // Verify at now + 65 seconds
        var result = tokenService.verifyToken(signed.token(), now.plusSeconds(65));
        assertThat(result).isInstanceOf(AsymmetricQRTokenService.ValidationResult.Failure.class);

        var failure = (AsymmetricQRTokenService.ValidationResult.Failure) result;
        assertThat(failure.reason()).isEqualTo("EXPIRED");
    }

    @Test
    @DisplayName("Tampered signature fails verification with BAD_SIGNATURE")
    void testTamperedSignature() {
        Instant now = Instant.ofEpochSecond(Instant.now().getEpochSecond());
        var signed = tokenService.issuePaymentToken("pay-12345", "merch-987", 120, now);

        String[] parts = signed.token().split("\\.");
        byte[] sigBytes = java.util.Base64.getUrlDecoder().decode(parts[1]);
        sigBytes[sigBytes.length - 2] ^= 0x55; // Bitwise flip byte in ECDSA signature
        String tamperedSig = java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(sigBytes);
        String tamperedToken = parts[0] + "." + tamperedSig;

        var result = tokenService.verifyToken(tamperedToken, now);
        assertThat(result).isInstanceOf(AsymmetricQRTokenService.ValidationResult.Failure.class);

        var failure = (AsymmetricQRTokenService.ValidationResult.Failure) result;
        assertThat(failure.reason()).isEqualTo("BAD_SIGNATURE");
    }

    @Test
    @DisplayName("Item shelf token verification")
    void testItemToken() {
        Instant now = Instant.now();
        String token = tokenService.issueItemToken("item-sku-001", "merch-987", now);

        var result = tokenService.verifyToken(token, now.plusSeconds(3600));
        assertThat(result).isInstanceOf(AsymmetricQRTokenService.ValidationResult.Success.class);

        var success = (AsymmetricQRTokenService.ValidationResult.Success) result;
        assertThat(success.payload().kind()).isEqualTo("ITEM");
        assertThat(success.payload().ref()).isEqualTo("item-sku-001");
        assertThat(success.payload().merchantId()).isEqualTo("merch-987");
    }
}
