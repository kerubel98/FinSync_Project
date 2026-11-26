package com.finsync.user.infrastructure;

import com.finsync.common.domain.Money;
import com.finsync.user.domain.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@Repository
public class PostgresPullRepository {

    private final JdbcTemplate jdbcTemplate;
    private final Map<String, ConnectedAccount> memoryConnected = new ConcurrentHashMap<>();
    private final Map<String, PullRequest> memoryPulls = new ConcurrentHashMap<>();

    @Autowired(required = false)
    public PostgresPullRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public PostgresPullRepository() {
        this(null);
    }

    public void saveConnectedAccount(ConnectedAccount account) {
        memoryConnected.put(account.getConnectionId(), account);
        if (jdbcTemplate != null) {
            try {
                jdbcTemplate.update(
                        """
                        INSERT INTO connected_accounts (
                          connection_id, user_id, linked_account_id, bank_code, session_id,
                          encrypted_token, status, created_at, authorized_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                        ON CONFLICT (connection_id) DO UPDATE SET
                          encrypted_token = EXCLUDED.encrypted_token,
                          status = EXCLUDED.status,
                          authorized_at = EXCLUDED.authorized_at
                        """,
                        account.getConnectionId(),
                        account.getUserId(),
                        account.getLinkedAccountId(),
                        account.getBankCode(),
                        account.getSessionId(),
                        account.getEncryptedToken(),
                        account.getStatus().name(),
                        Timestamp.from(account.getCreatedAt()),
                        account.getAuthorizedAt() != null ? Timestamp.from(account.getAuthorizedAt()) : null
                );
            } catch (Exception ignored) {}
        }
    }

    public Optional<ConnectedAccount> findConnectedAccountById(String connectionId) {
        return Optional.ofNullable(memoryConnected.get(connectionId));
    }

    public Optional<ConnectedAccount> findConnectedAccountBySessionId(String sessionId) {
        for (ConnectedAccount c : memoryConnected.values()) {
            if (c.getSessionId().equals(sessionId)) return Optional.of(c);
        }
        return Optional.empty();
    }

    public Optional<ConnectedAccount> findActiveConnectedAccount(String userId, String linkedAccountId) {
        for (ConnectedAccount c : memoryConnected.values()) {
            if (c.getUserId().equals(userId) && c.getLinkedAccountId().equals(linkedAccountId) && c.getStatus() == ConnectionStatus.AUTHORIZED) {
                return Optional.of(c);
            }
        }
        return Optional.empty();
    }

    public void savePullRequest(PullRequest pull) {
        memoryPulls.put(pull.getPullId(), pull);
        if (jdbcTemplate != null) {
            try {
                jdbcTemplate.update(
                        """
                        INSERT INTO pull_requests (
                          pull_id, user_id, route, amount, idempotency_key, status, pull_ref, error_message, created_at, completed_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        ON CONFLICT (pull_id) DO UPDATE SET
                          status = EXCLUDED.status,
                          pull_ref = EXCLUDED.pull_ref,
                          error_message = EXCLUDED.error_message,
                          completed_at = EXCLUDED.completed_at
                        """,
                        pull.getPullId(),
                        pull.getUserId(),
                        pull.getRoute().name(),
                        pull.getAmount().getAmount(),
                        pull.getIdempotencyKey(),
                        pull.getStatus().name(),
                        pull.getPullRef(),
                        pull.getErrorMessage(),
                        Timestamp.from(pull.getCreatedAt()),
                        pull.getCompletedAt() != null ? Timestamp.from(pull.getCompletedAt()) : null
                );
            } catch (Exception ignored) {}
        }
    }

    public Optional<PullRequest> findPullRequestById(String pullId) {
        return Optional.ofNullable(memoryPulls.get(pullId));
    }

    public Optional<PullRequest> findPullRequestByIdempotencyKey(String idempotencyKey) {
        for (PullRequest p : memoryPulls.values()) {
            if (p.getIdempotencyKey().equals(idempotencyKey)) return Optional.of(p);
        }
        return Optional.empty();
    }

    public List<PullRequest> findPullsByUserId(String userId) {
        List<PullRequest> list = new ArrayList<>();
        for (PullRequest p : memoryPulls.values()) {
            if (p.getUserId().equals(userId)) list.add(p);
        }
        return list;
    }
}
