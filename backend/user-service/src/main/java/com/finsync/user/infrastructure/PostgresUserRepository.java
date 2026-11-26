package com.finsync.user.infrastructure;

import com.finsync.user.domain.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@Repository
public class PostgresUserRepository {

    private final JdbcTemplate jdbcTemplate;
    private final Map<String, User> memoryUsers = new ConcurrentHashMap<>();
    private final Map<String, LinkedBankAccount> memoryAccounts = new ConcurrentHashMap<>();

    @Autowired(required = false)
    public PostgresUserRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public PostgresUserRepository() {
        this(null);
    }

    public void save(User user) {
        memoryUsers.put(user.getUserId(), user);
        if (jdbcTemplate != null) {
            try {
                jdbcTemplate.update(
                        """
                        INSERT INTO users (user_id, national_id_hash, phone, kyc_status, roles, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?::text[], NOW(), NOW())
                        ON CONFLICT (user_id) DO UPDATE SET
                          phone = EXCLUDED.phone,
                          kyc_status = EXCLUDED.kyc_status,
                          roles = EXCLUDED.roles,
                          updated_at = NOW()
                        """,
                        user.getUserId(),
                        user.getNationalIdHash(),
                        user.getPhone(),
                        user.getKycStatus().name(),
                        user.getRoles().stream().map(Enum::name).toArray(String[]::new)
                );
            } catch (Exception ignored) {}
        }
    }

    public Optional<User> findById(String userId) {
        if (memoryUsers.containsKey(userId)) {
            return Optional.of(memoryUsers.get(userId));
        }
        if (jdbcTemplate != null) {
            try {
                List<User> list = jdbcTemplate.query(
                        "SELECT user_id, national_id_hash, phone, kyc_status, roles FROM users WHERE user_id = ?",
                        (rs, rowNum) -> {
                            String[] rolesArr = (String[]) rs.getArray("roles").getArray();
                            Set<Role> roles = new HashSet<>();
                            for (String r : rolesArr) roles.add(Role.valueOf(r));
                            return new User(
                                    rs.getString("user_id"),
                                    rs.getString("national_id_hash"),
                                    rs.getString("phone"),
                                    roles,
                                    KYCStatus.valueOf(rs.getString("kyc_status"))
                            );
                        },
                        userId
                );
                if (!list.isEmpty()) {
                    memoryUsers.put(userId, list.get(0));
                    return Optional.of(list.get(0));
                }
            } catch (Exception ignored) {}
        }
        return Optional.empty();
    }

    public void saveLinkedAccount(LinkedBankAccount account) {
        memoryAccounts.put(account.getAccountId(), account);
    }

    public Optional<LinkedBankAccount> findLinkedAccountById(String accountId) {
        return Optional.ofNullable(memoryAccounts.get(accountId));
    }

    public List<LinkedBankAccount> findLinkedAccountsByUserId(String userId) {
        List<LinkedBankAccount> list = new ArrayList<>();
        for (LinkedBankAccount a : memoryAccounts.values()) {
            if (a.getUserId().equals(userId)) list.add(a);
        }
        return list;
    }
}
