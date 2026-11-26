package com.finsync.user.domain;

import com.finsync.crypto.AESGCMCrypto;

import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/**
 * ConnectedAccount (IPS Route B):
 * Stores the connectionToken encrypted at rest (AES-256-GCM).
 */
public class ConnectedAccount {

    private final String connectionId;
    private final String userId;
    private final String linkedAccountId;
    private final String bankCode;
    private final String sessionId;
    private final Instant createdAt;

    private String encryptedToken;
    private ConnectionStatus status;
    private Instant authorizedAt;

    public ConnectedAccount(
            String connectionId,
            String userId,
            String linkedAccountId,
            String bankCode,
            String sessionId,
            String encryptedToken,
            ConnectionStatus status,
            Instant createdAt,
            Instant authorizedAt
    ) {
        this.connectionId = connectionId != null ? connectionId : UUID.randomUUID().toString();
        this.userId = Objects.requireNonNull(userId, "userId must not be null");
        this.linkedAccountId = Objects.requireNonNull(linkedAccountId, "linkedAccountId must not be null");
        this.bankCode = Objects.requireNonNull(bankCode, "bankCode must not be null");
        this.sessionId = Objects.requireNonNull(sessionId, "sessionId must not be null");
        this.encryptedToken = encryptedToken;
        this.status = status != null ? status : ConnectionStatus.PENDING;
        this.createdAt = createdAt != null ? createdAt : Instant.now();
        this.authorizedAt = authorizedAt;
    }

    public ConnectedAccount(String userId, String linkedAccountId, String bankCode, String sessionId) {
        this(UUID.randomUUID().toString(), userId, linkedAccountId, bankCode, sessionId, null, ConnectionStatus.PENDING, Instant.now(), null);
    }

    public String getConnectionId() {
        return connectionId;
    }

    public String getUserId() {
        return userId;
    }

    public String getLinkedAccountId() {
        return linkedAccountId;
    }

    public String getBankCode() {
        return bankCode;
    }

    public String getSessionId() {
        return sessionId;
    }

    public String getEncryptedToken() {
        return encryptedToken;
    }

    public void setEncryptedToken(String encryptedToken) {
        this.encryptedToken = encryptedToken;
    }

    public ConnectionStatus getStatus() {
        return status;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getAuthorizedAt() {
        return authorizedAt;
    }

    public void authorize(String rawConnectionToken, String encryptionSecret) {
        if (this.status == ConnectionStatus.REVOKED) {
            throw new IllegalStateException("Revoked connection cannot be re-authorized");
        }
        if (rawConnectionToken == null || rawConnectionToken.isBlank()) {
            throw new IllegalArgumentException("connectionToken is required to authorize");
        }
        this.encryptedToken = AESGCMCrypto.encrypt(rawConnectionToken, encryptionSecret);
        this.status = ConnectionStatus.AUTHORIZED;
        this.authorizedAt = Instant.now();
    }

    public void reject() {
        if (this.status == ConnectionStatus.AUTHORIZED) {
            throw new IllegalStateException("Authorized connection cannot be rejected");
        }
        this.status = ConnectionStatus.REJECTED;
    }

    public void revoke() {
        this.status = ConnectionStatus.REVOKED;
        this.encryptedToken = null;
    }

    public String decryptToken(String encryptionSecret) {
        if (this.status != ConnectionStatus.AUTHORIZED || this.encryptedToken == null) {
            throw new IllegalStateException("ConnectedAccount is not authorized (status: " + this.status + ")");
        }
        return AESGCMCrypto.decrypt(this.encryptedToken, encryptionSecret);
    }
}
