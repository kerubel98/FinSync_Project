package com.finsync.user.domain;

import com.finsync.crypto.AESGCMCrypto;

import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

public enum ConnectionStatus {
    PENDING,
    AUTHORIZED,
    REJECTED,
    REVOKED
}
