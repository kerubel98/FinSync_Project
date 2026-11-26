package com.finsync.payment.infrastructure.persistence;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.finsync.common.domain.Money;
import com.finsync.payment.domain.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * PostgreSQL Payment Repository with in-memory caching and fallback.
 */
@Repository
public class PostgresPaymentRepository implements IPriceSource {

    private final JdbcTemplate jdbcTemplate;
    private final ObjectMapper objectMapper;

    private final Map<String, PaymentRequest> payments = new ConcurrentHashMap<>();
    private final Map<String, Set<String>> merchantAccounts = new ConcurrentHashMap<>();
    private final Map<String, IPriceSource.ItemPrice> inventoryCatalog = new ConcurrentHashMap<>();

    @Autowired(required = false)
    public PostgresPaymentRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
        this.objectMapper = new ObjectMapper();
    }

    public PostgresPaymentRepository() {
        this(null);
    }

    public void registerMerchantAccounts(String merchantId, Set<String> accounts) {
        merchantAccounts.put(merchantId, new HashSet<>(accounts));
    }

    public void registerInventoryItem(String merchantId, String itemId, String name, Money price) {
        inventoryCatalog.put(merchantId + ":" + itemId, new IPriceSource.ItemPrice(name, price));
    }

    public Set<String> fetchMerchantAccounts(String merchantId) {
        if (merchantAccounts.containsKey(merchantId)) {
            return Collections.unmodifiableSet(merchantAccounts.get(merchantId));
        }
        if (jdbcTemplate != null) {
            try {
                List<String> list = jdbcTemplate.query(
                        "SELECT account_id FROM merchant_accounts WHERE merchant_id = ?",
                        (rs, rowNum) -> rs.getString("account_id"),
                        merchantId
                );
                Set<String> set = new HashSet<>(list);
                merchantAccounts.put(merchantId, set);
                return set;
            } catch (Exception ignored) {}
        }
        return Collections.emptySet();
    }

    @Override
    public Optional<ItemPrice> lookup(String merchantId, String itemId) {
        String key = merchantId + ":" + itemId;
        if (inventoryCatalog.containsKey(key)) {
            return Optional.of(inventoryCatalog.get(key));
        }
        if (jdbcTemplate != null) {
            try {
                List<ItemPrice> list = jdbcTemplate.query(
                        "SELECT name, price FROM inventory_items WHERE merchant_id = ? AND item_id = ?",
                        (rs, rowNum) -> new ItemPrice(
                                rs.getString("name"),
                                Money.of(rs.getBigDecimal("price"))
                        ),
                        merchantId,
                        itemId
                );
                if (!list.isEmpty()) {
                    ItemPrice item = list.get(0);
                    inventoryCatalog.put(key, item);
                    return Optional.of(item);
                }
            } catch (Exception ignored) {}
        }
        return Optional.empty();
    }

    public void save(PaymentRequest pr) {
        payments.put(pr.getPaymentId(), pr);
        if (jdbcTemplate != null) {
            try {
                jdbcTemplate.update(
                        """
                        INSERT INTO payment_requests (
                          payment_id, merchant_id, destination_account_id, created_by_role, created_by_id,
                          mode, status, assigned_to, total, qr_token, qr_expires_at,
                          paid_by_payer_id, paid_by_bank_account_id, cancel_requested_by, updated_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
                        ON CONFLICT (payment_id) DO UPDATE SET
                          status = EXCLUDED.status,
                          assigned_to = EXCLUDED.assigned_to,
                          qr_token = EXCLUDED.qr_token,
                          qr_expires_at = EXCLUDED.qr_expires_at,
                          paid_by_payer_id = EXCLUDED.paid_by_payer_id,
                          paid_by_bank_account_id = EXCLUDED.paid_by_bank_account_id,
                          cancel_requested_by = EXCLUDED.cancel_requested_by,
                          updated_at = NOW()
                        """,
                        pr.getPaymentId(),
                        pr.getMerchantId(),
                        pr.getDestinationAccountId(),
                        pr.getCreatedBy().role().name(),
                        pr.getCreatedBy().id(),
                        pr.getMode().name(),
                        pr.getStatus().name(),
                        pr.getAssignedTo(),
                        pr.getTotal().getAmount(),
                        pr.getQr() != null ? pr.getQr().token() : null,
                        pr.getQr() != null ? Timestamp.from(pr.getQr().expiresAt()) : null,
                        pr.getPaidBy() != null ? pr.getPaidBy().payerId() : null,
                        pr.getPaidBy() != null ? pr.getPaidBy().bankAccountId() : null,
                        pr.getCancelRequestedBy()
                );
            } catch (Exception ignored) {}
        }
    }

    public Optional<PaymentRequest> findPaymentById(String paymentId) {
        if (payments.containsKey(paymentId)) {
            return Optional.of(payments.get(paymentId));
        }
        return Optional.empty();
    }
}
