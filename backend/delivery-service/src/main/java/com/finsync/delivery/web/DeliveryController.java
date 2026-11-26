package com.finsync.delivery.web;

import com.finsync.common.domain.Money;
import com.finsync.delivery.domain.*;
import com.finsync.delivery.ports.IDeliveryRepository;
import com.finsync.delivery.ports.IEscrowGatewayClient;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping
public class DeliveryController {

    private final IDeliveryRepository repository;
    private final IEscrowGatewayClient escrowClient;
    private final DeliveryQR deliveryQR;

    public DeliveryController(IDeliveryRepository repository,
                              IEscrowGatewayClient escrowClient,
                              DeliveryQR deliveryQR) {
        this.repository = repository;
        this.escrowClient = escrowClient;
        this.deliveryQR = deliveryQR;
    }

    @GetMapping("/health")
    public Map<String, Object> health() {
        return Map.of("status", "UP", "service", "delivery-service", "port", 3006);
    }

    public record CreateDeliveryRequest(
            String payerId,
            String merchantId,
            FeesPayload fees,
            GeoPointPayload destination,
            Double scanRadiusMeters
    ) {}

    public record FeesPayload(BigDecimal itemTotal, BigDecimal deliveryFee, BigDecimal serviceFee) {}
    public record GeoPointPayload(double lat, double lng) {}

    @PostMapping("/api/v1/deliveries")
    public ResponseEntity<?> createDelivery(@RequestBody CreateDeliveryRequest request) {
        if (request.payerId() == null || request.merchantId() == null ||
                request.fees() == null || request.destination() == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Missing required fields"));
        }

        try {
            Fees fees = new Fees(
                    Money.of(request.fees().itemTotal()),
                    Money.of(request.fees().deliveryFee()),
                    Money.of(request.fees().serviceFee())
            );
            GeoPoint dest = new GeoPoint(request.destination().lat(), request.destination().lng());
            double radius = request.scanRadiusMeters() != null ? request.scanRadiusMeters() : 100.0;

            DeliveryOrder order = new DeliveryOrder(request.payerId(), request.merchantId(), fees, dest, radius, null);

            // Escrow fund hold on payer's bank (INV-1, INV-7)
            Instant expiresAt = Instant.now().plus(1, ChronoUnit.HOURS);
            IEscrowGatewayClient.LockResult lockRes = escrowClient.lockFunds(
                    request.payerId(),
                    order.getLockAmount(),
                    order.getOrderId(),
                    expiresAt
            );

            if (!"LOCKED".equalsIgnoreCase(lockRes.status())) {
                return ResponseEntity.badRequest().body(Map.of("error", lockRes.reason() != null ? lockRes.reason() : "Fund lock failed"));
            }

            FundLock lock = new FundLock(lockRes.lockId(), request.payerId(), order.getOrderId(), order.getLockAmount(), expiresAt);
            order.confirmLock(lock);
            repository.save(order);

            return ResponseEntity.status(HttpStatus.CREATED).body(Map.of(
                    "orderId", order.getOrderId(),
                    "status", order.getStatus(),
                    "lockAmount", order.getLockAmount().getAmount(),
                    "lockId", lock.getLockId()
            ));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of("error", e.getMessage()));
        }
    }

    @GetMapping("/api/v1/deliveries/{orderId}")
    public ResponseEntity<?> getOrder(@PathVariable("orderId") String orderId) {
        var opt = repository.findById(orderId);
        if (opt.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Delivery order not found"));
        }
        DeliveryOrder order = opt.get();
        return ResponseEntity.ok(Map.of(
                "orderId", order.getOrderId(),
                "payerId", order.getPayerId(),
                "merchantId", order.getMerchantId(),
                "status", order.getStatus(),
                "lockAmount", order.getLockAmount().getAmount(),
                "providerId", order.getProviderId() != null ? order.getProviderId() : "",
                "qrToken", order.getQrToken() != null ? order.getQrToken() : "",
                "visibleToProviders", order.isVisibleToProviders()
        ));
    }

    @PostMapping("/api/v1/deliveries/{orderId}/merchant-confirm")
    public ResponseEntity<?> merchantConfirm(@PathVariable("orderId") String orderId) {
        var opt = repository.findById(orderId);
        if (opt.isEmpty()) return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Delivery order not found"));

        DeliveryOrder order = opt.get();
        try {
            order.merchantConfirm(deliveryQR);
            repository.save(order);
            return ResponseEntity.ok(Map.of(
                    "orderId", order.getOrderId(),
                    "status", order.getStatus(),
                    "qrToken", order.getQrToken()
            ));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    public record PickupRequest(String providerId) {}

    @PostMapping("/api/v1/deliveries/{orderId}/pickup")
    public ResponseEntity<?> pickup(@PathVariable("orderId") String orderId, @RequestBody PickupRequest body) {
        var opt = repository.findById(orderId);
        if (opt.isEmpty()) return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Delivery order not found"));
        if (body.providerId() == null || body.providerId().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Missing providerId"));
        }

        DeliveryOrder order = opt.get();
        try {
            order.pickUp(body.providerId());
            repository.save(order);
            return ResponseEntity.ok(Map.of(
                    "orderId", order.getOrderId(),
                    "status", order.getStatus(),
                    "providerId", order.getProviderId()
            ));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    public record ScanDeliveryRequest(String token, String payerId, GeoPointPayload gps) {}

    @PostMapping("/api/v1/deliveries/{orderId}/scan")
    public ResponseEntity<?> scanDelivery(@PathVariable("orderId") String orderId, @RequestBody ScanDeliveryRequest body) {
        var opt = repository.findById(orderId);
        if (opt.isEmpty()) return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Delivery order not found"));
        if (body.token() == null || body.payerId() == null || body.gps() == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Missing required fields: token, payerId, gps"));
        }

        DeliveryOrder order = opt.get();
        try {
            GeoPoint point = new GeoPoint(body.gps().lat(), body.gps().lng());
            ScanResult result = order.scanDelivery(body.token(), body.payerId(), point, deliveryQR);
            if (!result.ok()) {
                return ResponseEntity.badRequest().body(Map.of("error", result.reason()));
            }

            repository.save(order);
            return ResponseEntity.ok(Map.of(
                    "orderId", order.getOrderId(),
                    "status", order.getStatus(),
                    "delivered", true
            ));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    public record SettleRequest(String merchantAccountId, String providerAccountId, String platformAccountId) {}

    @PostMapping("/api/v1/deliveries/{orderId}/settle")
    public ResponseEntity<?> settle(@PathVariable("orderId") String orderId, @RequestBody SettleRequest body) {
        var opt = repository.findById(orderId);
        if (opt.isEmpty()) return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Delivery order not found"));
        if (body.merchantAccountId() == null || body.providerAccountId() == null || body.platformAccountId() == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Missing recipient account IDs"));
        }

        DeliveryOrder order = opt.get();
        try {
            List<Split> splits = order.settle(body.merchantAccountId(), body.providerAccountId(), body.platformAccountId());

            if (order.getLock() != null) {
                IEscrowGatewayClient.RailResult railRes = escrowClient.settleSplit(order.getLock().getLockId(), splits);
                if (!railRes.ok()) {
                    return ResponseEntity.badRequest().body(Map.of("error", railRes.reason() != null ? railRes.reason() : "Settlement rejected"));
                }
            }

            repository.save(order);
            return ResponseEntity.ok(Map.of(
                    "orderId", order.getOrderId(),
                    "status", order.getStatus(),
                    "splits", splits
            ));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }
}
