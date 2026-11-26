package com.finsync.user.domain;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ConnectedAccountTest {

    private static final String SECRET = "connection-token-secret-32b";
    private static final String RAW_TOKEN = "raw_bank_connection_token_sample_123";

    @Test
    @DisplayName("ConnectedAccount authorization encrypts token with AES-256-GCM and decrypts successfully")
    void testConnectedAccountEncryptionRoundtrip() {
        ConnectedAccount conn = new ConnectedAccount("user-1", "acc-link-1", "CBE", "sess-100");
        assertThat(conn.getStatus()).isEqualTo(ConnectionStatus.PENDING);

        conn.authorize(RAW_TOKEN, SECRET);
        assertThat(conn.getStatus()).isEqualTo(ConnectionStatus.AUTHORIZED);
        assertThat(conn.getEncryptedToken()).contains(":"); // iv:tag:enc format
        assertThat(conn.getAuthorizedAt()).isNotNull();

        String decrypted = conn.decryptToken(SECRET);
        assertThat(decrypted).isEqualTo(RAW_TOKEN);

        // Revoke
        conn.revoke();
        assertThat(conn.getStatus()).isEqualTo(ConnectionStatus.REVOKED);
        assertThatThrownBy(() -> conn.decryptToken(SECRET))
                .isInstanceOf(IllegalStateException.class);
    }
}
