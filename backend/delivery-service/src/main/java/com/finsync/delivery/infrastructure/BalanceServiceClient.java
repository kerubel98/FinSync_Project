package com.finsync.delivery.infrastructure;

import com.finsync.common.domain.Money;
import com.finsync.delivery.domain.Split;
import com.finsync.delivery.ports.IBalanceServiceClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestTemplate;

import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Component
public class BalanceServiceClient implements IBalanceServiceClient {
    private static final Logger log = LoggerFactory.getLogger(BalanceServiceClient.class);

    private final RestTemplate restTemplate;
    private final String balanceServiceUrl;

    public BalanceServiceClient(
            RestTemplateBuilder builder,
            @Value("${finsync.balance-service.url:http://balance-service:3008}") String balanceServiceUrl
    ) {
        this.restTemplate = builder
                .setConnectTimeout(Duration.ofMillis(1500))
                .setReadTimeout(Duration.ofMillis(2000))
                .build();
        this.balanceServiceUrl = balanceServiceUrl;
    }

    @Override
    public ReserveResult reserve(String userId, String orderId, Money amount) {
        String url = balanceServiceUrl + "/api/v1/balance/reserve";
        try {
            Map<String, Object> req = Map.of(
                    "userId", userId,
                    "orderId", orderId,
                    "amount", amount.getAmount()
            );
            ResponseEntity<Map> res = restTemplate.postForEntity(url, req, Map.class);
            if (res.getStatusCode().is2xxSuccessful() && res.getBody() != null) {
                Object reserveIdObj = res.getBody().get("reserveId");
                if (reserveIdObj instanceof String reserveId && !reserveId.isBlank()) {
                    return new ReserveResult(true, reserveId, null);
                }
                return new ReserveResult(false, null, "balance-service returned empty reserveId");
            }
            return new ReserveResult(false, null, "balance-service rejected reserve with HTTP " + res.getStatusCode());
        } catch (Exception e) {
            log.error("Fail-closed INV-1/INV-7: Remote balance-service unreachable or failed at {}: {}", url, e.getMessage());
            return new ReserveResult(false, null, "balance-service unreachable: " + e.getMessage());
        }
    }

    @Override
    public SettleResult settleReserve(String userId, String reserveId, List<Split> splits) {
        String url = balanceServiceUrl + "/api/v1/balance/reserves/" + reserveId + "/settle";
        try {
            List<Map<String, Object>> splitsPayload = splits.stream()
                    .map(s -> {
                        Map<String, Object> item = new ConcurrentHashMap<>();
                        item.put("recipientAccountId", s.recipientAccountId());
                        item.put("amount", s.amount().getAmount());
                        item.put("purpose", s.purpose() != null ? s.purpose() : "split");
                        return item;
                    })
                    .toList();
            Map<String, Object> req = Map.of(
                    "userId", userId,
                    "splits", splitsPayload
            );
            ResponseEntity<Map> res = restTemplate.postForEntity(url, req, Map.class);
            if (res.getStatusCode().is2xxSuccessful()) {
                return new SettleResult(true, "settle-" + reserveId, null);
            }
            return new SettleResult(false, null, "balance-service rejected settlement with HTTP " + res.getStatusCode());
        } catch (Exception e) {
            log.error("Fail-closed INV-1/INV-7: Remote balance-service settlement failed at {}: {}", url, e.getMessage());
            return new SettleResult(false, null, "balance-service settlement unreachable: " + e.getMessage());
        }
    }

    @Override
    public void releaseReserve(String userId, String reserveId) {
        String url = balanceServiceUrl + "/api/v1/balance/reserves/" + reserveId + "/release";
        try {
            restTemplate.postForEntity(url, Map.of("userId", userId), Map.class);
        } catch (Exception e) {
            log.error("Failed to release reserve {} on balance-service at {}: {}", reserveId, url, e.getMessage());
        }
    }
}
