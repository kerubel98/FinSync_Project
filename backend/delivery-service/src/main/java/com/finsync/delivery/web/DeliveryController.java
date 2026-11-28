package com.finsync.delivery.web;

import com.finsync.common.domain.Money;
import com.finsync.delivery.domain.*;
import com.finsync.delivery.ports.IBalanceServiceClient;
import com.finsync.delivery.ports.IDeliveryRepository;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping
public class DeliveryController {

    private final IDeliveryRepository repository;
    private final IBalanceServiceClient balanceServiceClient;
    private final CodeService codeService;
    private final DeliveryQR deliveryQR;

    public DeliveryController(
            IDeliveryRepository repository,
            IBalanceServiceClient balanceServiceClient,
            CodeService codeService,
            DeliveryQR deliveryQR) {
        this.repository = repository;
        this.balanceServiceClient = balanceServiceClient;
        this.codeService = codeService;
        this.deliveryQR = deliveryQR;
    }

    @GetMapping("/health")
    public Map<String, Object> health() {
        return Map.of("status", "UP", "service", "delivery-service", "port", 3006, "version", "2.1");
    }

    // ==========================================
    // Request DTOs
    // ==========================================

    public record PlaceDto(String area, String address, String phone) {
    }

    public record ItemDto(String name, double weightKg, String pictureRef) {
    }

    public record FeesPayload(BigDecimal itemTotal, BigDecimal deliveryFee, BigDecimal serviceFee) {
    }

    public record GeoPointPayload(double lat, double lng) {
    }

    public record CreateDeliveryRequest(
            String customerId,
            String payerId, // alias
            String merchantId,
            PlaceDto pickup,
            PlaceDto dropoff,
            ItemDto item,
            FeesPayload fees,
            GeoPointPayload destination,
            Double scanRadiusMeters,
            Boolean autoReserve) {
    }

    public record ReserveRequest(String reserveId, String payerId, BigDecimal amount) {
    }

    public record ActionRequest(String by) {
    }

    public record AssignRequest(String courierId) {
    }

    public record PreparePickupRequest(String courierId, String photoRef, String itemId) {
    }

    public record DispatchScanRequest(String token, String scannedByMerchantId) {
    }

    public record HandoverCodeRequest(String by) {
    }

    public record StartHandoverRequest(String token, String scannedBy, GeoPointPayload gps) {
    }

    public record DisputeRequest(String byCustomerId, String reason) {
    }

    public record SettleRequest(String merchantAccountId, String courierAccountId, String platformAccountId,
            String providerAccountId) {
    }

    public record PickupRequest(String providerId) {
    }

    public record ScanDeliveryRequest(String token, String payerId, GeoPointPayload gps) {
    }

    // ==========================================
    // 1. Order Creation & Fund Reservation
    // ==========================================

    @PostMapping({ "/api/v1/deliveries", "/api/v1/deliveries/request" })
    public ResponseEntity<?> createDelivery(@RequestBody CreateDeliveryRequest request) {
        String payer = request.customerId() != null ? request.customerId() : request.payerId();
        if (payer == null || request.merchantId() == null || request.fees() == null || request.destination() == null) {
            return ResponseEntity.badRequest().body(
                    Map.of("error", "Missing required fields: customerId/payerId, merchantId, fees, destination"));
        }

        try {
            Fees fees = new Fees(
                    Money.of(request.fees().itemTotal()),
                    Money.of(request.fees().deliveryFee()),
                    Money.of(request.fees().serviceFee()));
            GeoPoint dest = new GeoPoint(request.destination().lat(), request.destination().lng());
            double radius = request.scanRadiusMeters() != null ? request.scanRadiusMeters() : 100.0;

            Place pickup = request.pickup() != null
                    ? new Place(request.pickup().area(), request.pickup().address(),
                            request.pickup().phone() != null ? request.pickup().phone() : "")
                    : new Place("Bole District", "Merchant Main Store, Bole Rd", "+251911223344");

            Place dropoff = request.dropoff() != null
                    ? new Place(request.dropoff().area(), request.dropoff().address(),
                            request.dropoff().phone() != null ? request.dropoff().phone() : "")
                    : new Place("Kazanchis", "Customer Residence, Bldg 4B", "+251911998877");

            Item item = request.item() != null
                    ? new Item(request.item().name(), request.item().weightKg(),
                            request.item().pictureRef() != null ? request.item().pictureRef() : "")
                    : new Item("Standard Parcel", 1.2, "");

            DeliveryOrder order = new DeliveryOrder(
                    null,
                    payer,
                    request.merchantId(),
                    pickup,
                    dropoff,
                    dest,
                    item,
                    fees,
                    radius);

            // Reserve funds via balance-service (INV-1, INV-7)
            boolean autoReserve = request.autoReserve() == null || request.autoReserve();
            if (autoReserve) {
                var reserveRes = balanceServiceClient.reserve(payer, order.getOrderId(), order.getLockAmount());
                if (!reserveRes.ok()) {
                    return ResponseEntity.badRequest()
                            .body(Map.of("error", "Failed to reserve customer funds: " + reserveRes.reason()));
                }
                order.reserve(reserveRes.reserveId(), payer, order.getLockAmount());
            }

            repository.save(order);

            return ResponseEntity.status(HttpStatus.CREATED).body(Map.of(
                    "orderId", order.getOrderId(),
                    "status", order.getStatus().name(),
                    "lockAmount", order.getLockAmount().getAmount(),
                    "reserveId", order.getReserveId() != null ? order.getReserveId() : ""));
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
        java.util.Map<String, Object> resp = new java.util.LinkedHashMap<>();
        resp.put("orderId", order.getOrderId());
        resp.put("customerId", order.getCustomerId());
        resp.put("payerId", order.getPayerId());
        resp.put("merchantId", order.getMerchantId());
        resp.put("courierId", order.getCourierId() != null ? order.getCourierId() : "");
        resp.put("status", order.getStatus().name());
        resp.put("lockAmount", order.getLockAmount().getAmount());
        resp.put("reserveId", order.getReserveId() != null ? order.getReserveId() : "");
        resp.put("pickupCodeIssued", order.getPickupToken() != null);
        resp.put("handoverCodeIssued", order.getHandoverToken() != null);
        resp.put("visibleToProviders", order.isVisibleToProviders());
        return ResponseEntity.ok(resp);
    }

    private ResponseEntity<?> verifyActor(String headerActorId, String claimedActorId) {
        if (headerActorId != null && !headerActorId.isBlank() && !headerActorId.equals(claimedActorId)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("error", "Caller X-Actor-Id does not match claimed actor"));
        }
        return null;
    }

    @PostMapping("/api/v1/deliveries/{orderId}/reserve")
    public ResponseEntity<?> reserveOrder(@PathVariable("orderId") String orderId, @RequestBody ReserveRequest req) {
        var opt = repository.findById(orderId);
        if (opt.isEmpty())
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Delivery order not found"));
        DeliveryOrder order = opt.get();

        try {
            order.reserve(req.reserveId(), req.payerId(), Money.of(req.amount()));
            repository.save(order);
            return ResponseEntity.ok(Map.of("orderId", order.getOrderId(), "status", order.getStatus().name(),
                    "reserveId", req.reserveId()));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // ==========================================
    // 2. Merchant Accept / Decline
    // ==========================================

    @PostMapping("/api/v1/deliveries/{orderId}/accept")
    public ResponseEntity<?> acceptOrder(@PathVariable("orderId") String orderId,
            @RequestHeader(value = "X-Actor-Id", required = false) String actorId,
            @RequestBody(required = false) ActionRequest req) {
        var opt = repository.findById(orderId);
        if (opt.isEmpty())
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Delivery order not found"));
        DeliveryOrder order = opt.get();

        try {
            String by = req != null && req.by() != null ? req.by() : "MERCHANT";
            var authErr = verifyActor(actorId, by);
            if (authErr != null) return authErr;
            order.accept(by);
            repository.save(order);
            return ResponseEntity.ok(Map.of("orderId", order.getOrderId(), "status", order.getStatus().name()));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/api/v1/deliveries/{orderId}/decline")
    public ResponseEntity<?> declineOrder(@PathVariable("orderId") String orderId,
            @RequestHeader(value = "X-Actor-Id", required = false) String actorId,
            @RequestBody(required = false) ActionRequest req) {
        var opt = repository.findById(orderId);
        if (opt.isEmpty())
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Delivery order not found"));
        DeliveryOrder order = opt.get();

        try {
            String by = req != null && req.by() != null ? req.by() : "MERCHANT";
            var authErr = verifyActor(actorId, by);
            if (authErr != null) return authErr;
            String reserveIdToRelease = order.decline(by);
            if (reserveIdToRelease != null) {
                balanceServiceClient.releaseReserve(order.getCustomerId(), reserveIdToRelease);
            }
            repository.save(order);
            return ResponseEntity.ok(Map.of("orderId", order.getOrderId(), "status", order.getStatus().name(),
                    "releasedReserveId", reserveIdToRelease != null ? reserveIdToRelease : ""));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // ==========================================
    // 3. Courier Assignment & Privacy Views
    // ==========================================

    @PostMapping("/api/v1/deliveries/{orderId}/assign")
    public ResponseEntity<?> assignCourier(@PathVariable("orderId") String orderId, @RequestBody AssignRequest req) {
        var opt = repository.findById(orderId);
        if (opt.isEmpty())
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Delivery order not found"));
        DeliveryOrder order = opt.get();

        try {
            order.assign(req.courierId());
            repository.save(order);
            return ResponseEntity.ok(Map.of("orderId", order.getOrderId(), "status", order.getStatus().name(),
                    "courierId", order.getCourierId()));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @GetMapping("/api/v1/deliveries/{orderId}/portal-view")
    public ResponseEntity<?> portalView(@PathVariable("orderId") String orderId) {
        var opt = repository.findById(orderId);
        if (opt.isEmpty())
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Delivery order not found"));
        try {
            return ResponseEntity.ok(opt.get().portalView());
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @GetMapping("/api/v1/deliveries/{orderId}/courier-view")
    public ResponseEntity<?> courierView(@PathVariable("orderId") String orderId,
            @RequestParam("courierId") String courierId) {
        var opt = repository.findById(orderId);
        if (opt.isEmpty())
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Delivery order not found"));
        try {
            return ResponseEntity.ok(opt.get().courierView(courierId));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // ==========================================
    // 4. Pickup Preparation & Merchant Dispatch
    // ==========================================

    @PostMapping("/api/v1/deliveries/{orderId}/pickup/prepare")
    public ResponseEntity<?> preparePickup(@PathVariable("orderId") String orderId,
            @RequestBody PreparePickupRequest req) {
        var opt = repository.findById(orderId);
        if (opt.isEmpty())
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Delivery order not found"));
        DeliveryOrder order = opt.get();

        try {
            ItemPhoto photo = new ItemPhoto(req.photoRef(), req.itemId());
            String token = order.preparePickup(req.courierId(), photo, codeService);
            repository.save(order);
            return ResponseEntity.ok(Map.of(
                    "orderId", order.getOrderId(),
                    "status", order.getStatus().name(),
                    "pickupToken", token,
                    "itemPhoto", photo));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/api/v1/deliveries/{orderId}/dispatch")
    public ResponseEntity<?> dispatch(@PathVariable("orderId") String orderId, @RequestBody DispatchScanRequest req) {
        var opt = repository.findById(orderId);
        if (opt.isEmpty())
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Delivery order not found"));
        DeliveryOrder order = opt.get();

        try {
            ScanResult result = order.dispatch(req.token(), req.scannedByMerchantId(), codeService);
            if (!result.ok()) {
                return ResponseEntity.badRequest().body(Map.of("error", result.reason()));
            }
            repository.save(order);
            return ResponseEntity.ok(Map.of(
                    "orderId", order.getOrderId(),
                    "status", order.getStatus().name(),
                    "dispatched", true));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/api/v1/deliveries/{orderId}/transit/start")
    public ResponseEntity<?> startTransit(@PathVariable("orderId") String orderId, @RequestBody ActionRequest req) {
        var opt = repository.findById(orderId);
        if (opt.isEmpty())
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Delivery order not found"));
        DeliveryOrder order = opt.get();

        try {
            order.startTransit(req.by());
            repository.save(order);
            return ResponseEntity.ok(Map.of(
                    "orderId", order.getOrderId(),
                    "status", order.getStatus().name(),
                    "inTransit", true));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // ==========================================
    // 5. Handover QR, Proximity Scan & Visual Approval Gate (INV-7)
    // ==========================================

    @PostMapping("/api/v1/deliveries/{orderId}/handover/code")
    public ResponseEntity<?> issueHandoverCode(@PathVariable("orderId") String orderId,
            @RequestBody HandoverCodeRequest req) {
        var opt = repository.findById(orderId);
        if (opt.isEmpty())
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Delivery order not found"));
        DeliveryOrder order = opt.get();

        try {
            String token = order.issueHandoverCode(req.by(), codeService);
            repository.save(order);
            return ResponseEntity.ok(Map.of(
                    "orderId", order.getOrderId(),
                    "status", order.getStatus().name(),
                    "handoverToken", token));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/api/v1/deliveries/{orderId}/handover/start")
    public ResponseEntity<?> startHandover(@PathVariable("orderId") String orderId,
            @RequestBody StartHandoverRequest req) {
        var opt = repository.findById(orderId);
        if (opt.isEmpty())
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Delivery order not found"));
        DeliveryOrder order = opt.get();

        try {
            GeoPoint point = new GeoPoint(req.gps().lat(), req.gps().lng());
            ScanResult result = order.startHandover(req.token(), req.scannedBy(), point, codeService);
            if (!result.ok()) {
                return ResponseEntity.badRequest().body(Map.of("error", result.reason()));
            }
            repository.save(order);
            return ResponseEntity.ok(Map.of(
                    "orderId", order.getOrderId(),
                    "status", order.getStatus().name(),
                    "handoverStarted", true));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/api/v1/deliveries/{orderId}/approve")
    public ResponseEntity<?> approveDelivery(@PathVariable("orderId") String orderId,
            @RequestHeader(value = "X-Actor-Id", required = false) String actorId,
            @RequestBody ActionRequest req) {
        var opt = repository.findById(orderId);
        if (opt.isEmpty())
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Delivery order not found"));
        DeliveryOrder order = opt.get();

        try {
            var authErr = verifyActor(actorId, req.by());
            if (authErr != null) return authErr;
            order.approve(req.by());
            repository.save(order);
            return ResponseEntity.ok(Map.of(
                    "orderId", order.getOrderId(),
                    "status", order.getStatus().name(),
                    "approved", true));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/api/v1/deliveries/{orderId}/dispute")
    public ResponseEntity<?> disputeDelivery(@PathVariable("orderId") String orderId,
            @RequestHeader(value = "X-Actor-Id", required = false) String actorId,
            @RequestBody DisputeRequest req) {
        var opt = repository.findById(orderId);
        if (opt.isEmpty())
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Delivery order not found"));
        DeliveryOrder order = opt.get();

        try {
            var authErr = verifyActor(actorId, req.byCustomerId());
            if (authErr != null) return authErr;
            order.dispute(req.byCustomerId(), req.reason());
            repository.save(order);
            return ResponseEntity.ok(Map.of(
                    "orderId", order.getOrderId(),
                    "status", order.getStatus().name(),
                    "disputed", true,
                    "reason", req.reason()));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // ==========================================
    // 6. Settlement via BalanceReserve (INV-1, INV-7)
    // ==========================================

    @PostMapping("/api/v1/deliveries/{orderId}/settle")
    public ResponseEntity<?> settle(@PathVariable("orderId") String orderId, @RequestBody SettleRequest body) {
        var opt = repository.findById(orderId);
        if (opt.isEmpty())
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Delivery order not found"));
        DeliveryOrder order = opt.get();

        String courierAcc = body.courierAccountId() != null ? body.courierAccountId() : body.providerAccountId();
        if (body.merchantAccountId() == null || courierAcc == null || body.platformAccountId() == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Missing recipient account IDs"));
        }

        // INV-7: Visual Approval Gate Check
        if (order.getStatus() != DeliveryStatus.APPROVED) {
            return ResponseEntity.badRequest().body(
                    Map.of("error", "Cannot settle delivery order before customer visual inspection approval (Current: "
                            + order.getStatus() + ")"));
        }

        try {
            List<Split> splits = order.settle(body.merchantAccountId(), courierAcc, body.platformAccountId());

            if (order.getReserveId() != null) {
                var settleRes = balanceServiceClient.settleReserve(order.getCustomerId(), order.getReserveId(), splits);
                if (!settleRes.ok()) {
                    return ResponseEntity.badRequest()
                            .body(Map.of("error", "Settlement rejected by balance-service: " + settleRes.reason()));
                }
            }

            repository.save(order);
            return ResponseEntity.ok(Map.of(
                    "orderId", order.getOrderId(),
                    "status", order.getStatus().name(),
                    "splits", splits));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // ==========================================
    // 7. Legacy Compatibility Endpoints
    // ==========================================

    @PostMapping("/api/v1/deliveries/{orderId}/merchant-confirm")
    public ResponseEntity<?> legacyMerchantConfirm(@PathVariable("orderId") String orderId) {
        var opt = repository.findById(orderId);
        if (opt.isEmpty())
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Delivery order not found"));
        DeliveryOrder order = opt.get();
        try {
            if (order.getStatus() == DeliveryStatus.RESERVED) {
                order.accept("MERCHANT");
            }
            String qrToken = deliveryQR.issue(order.getOrderId());
            repository.save(order);
            return ResponseEntity.ok(Map.of(
                    "orderId", order.getOrderId(),
                    "status", order.getStatus().name(),
                    "qrToken", qrToken));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/api/v1/deliveries/{orderId}/pickup")
    public ResponseEntity<?> legacyPickup(@PathVariable("orderId") String orderId, @RequestBody PickupRequest body) {
        return ResponseEntity.status(HttpStatus.GONE).body(Map.of(
                "error", "Legacy /pickup endpoint retired; use /assign, /pickup/prepare, /dispatch, and /transit/start (INV-7)"));
    }

    @PostMapping("/api/v1/deliveries/{orderId}/scan")
    public ResponseEntity<?> legacyScan(@PathVariable("orderId") String orderId,
            @RequestBody ScanDeliveryRequest body) {
        return ResponseEntity.status(HttpStatus.GONE).body(Map.of(
                "error", "Legacy /scan endpoint retired; use /handover/start followed by customer /approve (INV-7)"));
    }
}
