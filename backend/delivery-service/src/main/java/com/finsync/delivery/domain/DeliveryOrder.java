package com.finsync.delivery.domain;

import com.finsync.common.domain.Money;

import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * DeliveryOrder Aggregate Root (v2.1 Pre-Consumption Escrow & Visual Approval Gate).
 * Governing Invariants:
 * - INV-1: National Custody Rule (settles via balance-service Bank-Locked Reserve)
 * - INV-7: Escrow Handover Proximity (<= 100m) & Mandatory Customer Visual Approval Gate
 */
public class DeliveryOrder {
    private final String orderId;
    private final String customerId; // Payer
    private final String merchantId;
    private final Place pickup;
    private final Place dropoff;
    private final GeoPoint destination;
    private final Item item;
    private final Fees fees;
    private final double scanRadiusMeters;

    private DeliveryStatus status;
    private String reserveId;
    private String courierId;
    private ItemPhoto itemPhoto;
    private String pickupToken;
    private String handoverToken;
    private String disputeReason;

    public DeliveryOrder(
            String orderId,
            String customerId,
            String merchantId,
            Place pickup,
            Place dropoff,
            GeoPoint destination,
            Item item,
            Fees fees,
            double scanRadiusMeters
    ) {
        if (customerId == null || customerId.isBlank()) throw new IllegalArgumentException("customerId cannot be null or blank");
        if (merchantId == null || merchantId.isBlank()) throw new IllegalArgumentException("merchantId cannot be null or blank");
        if (fees == null) throw new IllegalArgumentException("fees cannot be null");
        if (pickup == null) throw new IllegalArgumentException("pickup place cannot be null");
        if (dropoff == null) throw new IllegalArgumentException("dropoff place cannot be null");
        if (destination == null) throw new IllegalArgumentException("destination cannot be null");

        this.orderId = orderId != null && !orderId.isBlank() ? orderId : UUID.randomUUID().toString();
        this.customerId = customerId;
        this.merchantId = merchantId;
        this.pickup = pickup;
        this.dropoff = dropoff;
        this.destination = destination;
        this.item = item != null ? item : new Item("Order Package", 1.0, "");
        this.fees = fees;
        this.scanRadiusMeters = scanRadiusMeters > 0 ? scanRadiusMeters : 100.0;
        this.status = DeliveryStatus.REQUESTED;
    }

    // Convenience constructor for simplified instantiation / backward compatibility
    public DeliveryOrder(String customerId, String merchantId, Fees fees, GeoPoint destination, double scanRadiusMeters, String orderId) {
        this(
                orderId,
                customerId,
                merchantId,
                new Place("Merchant Zone", "Merchant Store Location", "+251911000000"),
                new Place("Customer Area", "Customer Dropoff Address", "+251911999999"),
                destination,
                new Item("Order Package", 1.0, ""),
                fees,
                scanRadiusMeters
        );
    }

    public DeliveryOrder(String customerId, String merchantId, Fees fees, GeoPoint destination) {
        this(customerId, merchantId, fees, destination, 100.0, null);
    }

    /** Copy constructor for snapshot isolation in repository storage (AUD-DLV-005). */
    public DeliveryOrder(DeliveryOrder source) {
        this.orderId = source.orderId;
        this.customerId = source.customerId;
        this.merchantId = source.merchantId;
        this.pickup = source.pickup;
        this.dropoff = source.dropoff;
        this.destination = source.destination;
        this.item = source.item;
        this.fees = source.fees;
        this.scanRadiusMeters = source.scanRadiusMeters;
        this.status = source.status;
        this.reserveId = source.reserveId;
        this.courierId = source.courierId;
        this.itemPhoto = source.itemPhoto;
        this.pickupToken = source.pickupToken;
        this.handoverToken = source.handoverToken;
        this.disputeReason = source.disputeReason;
    }

    // Getters & Aliases
    public String getOrderId() { return orderId; }
    public String getCustomerId() { return customerId; }
    public String getPayerId() { return customerId; }
    public String getMerchantId() { return merchantId; }
    public Place getPickup() { return pickup; }
    public Place getDropoff() { return dropoff; }
    public GeoPoint getDestination() { return destination; }
    public Item getItem() { return item; }
    public Fees getFees() { return fees; }
    public double getScanRadiusMeters() { return scanRadiusMeters; }
    public DeliveryStatus getStatus() { return status; }
    public String getReserveId() { return reserveId; }
    public String getCourierId() { return courierId; }
    public String getProviderId() { return courierId; }
    public ItemPhoto getItemPhoto() { return itemPhoto; }
    public String getPickupToken() { return pickupToken; }
    public String getHandoverToken() { return handoverToken; }
    public String getDisputeReason() { return disputeReason; }

    public Money getLockAmount() {
        return fees.total();
    }

    public boolean isVisibleToProviders() {
        return status == DeliveryStatus.ACCEPTED;
    }

    private void checkState(DeliveryStatus expected, String message) {
        if (this.status != expected) {
            throw new IllegalStateException(message != null ? message : "Invalid state: " + this.status + " expected: " + expected);
        }
    }

    private void move(DeliveryStatus[] from, DeliveryStatus to) {
        boolean valid = Arrays.asList(from).contains(this.status);
        if (!valid) {
            throw new IllegalStateException("Illegal transition " + this.status + " -> " + to);
        }
        this.status = to;
    }

    // ==========================================
    // Lifecycle Transitions (v2.1 State Machine)
    // ==========================================

    /**
     * REQUESTED -> RESERVED
     * Binds internal BalanceReserve from balance-service.
     */
    public void reserve(String reserveId, String payerId, Money amount) {
        if (reserveId == null || reserveId.isBlank()) {
            throw new IllegalArgumentException("reserveId cannot be null or blank");
        }
        if (!this.customerId.equals(payerId)) {
            throw new IllegalArgumentException("Reserve payer does not match delivery customer");
        }
        if (!this.fees.total().equals(amount)) {
            throw new IllegalArgumentException("Reserved amount " + amount + " does not match total fees " + this.fees.total());
        }
        move(new DeliveryStatus[]{DeliveryStatus.REQUESTED}, DeliveryStatus.RESERVED);
        this.reserveId = reserveId;
    }

    /**
     * RESERVED -> ACCEPTED (Merchant accepts order)
     */
    public void accept(String by) {
        if (!"MERCHANT".equalsIgnoreCase(by) && !this.merchantId.equals(by)) {
            throw new IllegalArgumentException("Only the merchant can accept the delivery order");
        }
        move(new DeliveryStatus[]{DeliveryStatus.RESERVED}, DeliveryStatus.ACCEPTED);
    }

    /**
     * RESERVED -> DECLINED (Merchant declines order, returns reserveId to release)
     */
    public String decline(String by) {
        if (!"MERCHANT".equalsIgnoreCase(by) && !this.merchantId.equals(by)) {
            throw new IllegalArgumentException("Only the merchant can decline the delivery order");
        }
        move(new DeliveryStatus[]{DeliveryStatus.RESERVED}, DeliveryStatus.DECLINED);
        return this.reserveId;
    }

    /**
     * ACCEPTED -> ASSIGNED (Courier self-assigns or dispatch assigns courier)
     */
    public void assign(String courierId) {
        if (courierId == null || courierId.isBlank()) {
            throw new IllegalArgumentException("courierId cannot be null or blank");
        }
        move(new DeliveryStatus[]{DeliveryStatus.ACCEPTED}, DeliveryStatus.ASSIGNED);
        this.courierId = courierId;
    }

    /**
     * Privacy: Portal View for unassigned couriers browsing orders in ACCEPTED status.
     * Reveals only general zones and courier earnings. No recipient dropoff address!
     */
    public Map<String, Object> portalView() {
        if (this.status != DeliveryStatus.ACCEPTED) {
            throw new IllegalStateException("Portal view is only available for orders in ACCEPTED status");
        }
        return Map.of(
                "orderId", this.orderId,
                "pickupArea", this.pickup.area(),
                "dropoffArea", this.dropoff.area(),
                "courierFee", this.fees.deliveryFee().getAmount(),
                "itemWeightKg", this.item.weightKg()
        );
    }

    /**
     * Privacy: Courier View for the assigned courier.
     * Full drop-off address is hidden until DISPATCHED status.
     */
    public Map<String, Object> courierView(String callerCourierId) {
        if (this.courierId == null || !this.courierId.equals(callerCourierId)) {
            throw new IllegalArgumentException("Only the assigned courier can access courier view");
        }
        boolean dispatchedOrLater = this.status == DeliveryStatus.DISPATCHED
                || this.status == DeliveryStatus.IN_TRANSIT
                || this.status == DeliveryStatus.HANDOVER_STARTED
                || this.status == DeliveryStatus.APPROVED
                || this.status == DeliveryStatus.SETTLED;

        Place effectiveDropoff = dispatchedOrLater ? this.dropoff : this.dropoff.anonymized();

        return Map.of(
                "orderId", this.orderId,
                "status", this.status.name(),
                "pickup", this.pickup,
                "dropoff", effectiveDropoff,
                "courierFee", this.fees.deliveryFee().getAmount(),
                "item", this.item,
                "itemPhoto", this.itemPhoto != null ? this.itemPhoto : Map.of()
        );
    }

    /**
     * ASSIGNED -> PICKUP_PREPARED
     * Courier captures item photo and item ID, issuing a single-use PICKUP QR token for merchant verification.
     */
    public String preparePickup(String courierId, ItemPhoto photo, CodeService codes) {
        if (!this.courierId.equals(courierId)) {
            throw new IllegalArgumentException("Only the assigned courier can prepare pickup");
        }
        if (photo == null) {
            throw new IllegalArgumentException("ItemPhoto is required to prepare pickup");
        }
        move(new DeliveryStatus[]{DeliveryStatus.ASSIGNED}, DeliveryStatus.PICKUP_PREPARED);
        this.itemPhoto = photo;
        this.pickupToken = codes.issue("PICKUP", this.orderId, "COURIER");
        return this.pickupToken;
    }

    /**
     * PICKUP_PREPARED -> DISPATCHED
     * Merchant scans the courier's PICKUP QR code to verify and release the parcel.
     */
    public ScanResult dispatch(String token, String scannedByMerchantId, CodeService codes, Instant now) {
        if (this.status != DeliveryStatus.PICKUP_PREPARED) {
            return ScanResult.failure("Order is not prepared for pickup");
        }
        if (!this.merchantId.equals(scannedByMerchantId)) {
            return ScanResult.failure("Only the merchant can dispatch the package");
        }
        CodeService.VerificationResult v = codes.verify(token, now);
        if (!v.ok()) {
            return ScanResult.failure(v.reason());
        }
        if (!"PICKUP".equals(v.payload().k()) || !this.orderId.equals(v.payload().oid())) {
            return ScanResult.failure("Invalid pickup token for this order");
        }
        if (!codes.use(v.payload())) {
            return ScanResult.failure("Pickup token already used");
        }
        this.status = DeliveryStatus.DISPATCHED;
        return ScanResult.success();
    }

    public ScanResult dispatch(String token, String scannedByMerchantId, CodeService codes) {
        return dispatch(token, scannedByMerchantId, codes, Instant.now());
    }

    /**
     * DISPATCHED -> IN_TRANSIT
     * Courier acknowledges package dispatch and starts transit to destination.
     */
    public void startTransit(String courierId) {
        if (!this.courierId.equals(courierId)) {
            throw new IllegalArgumentException("Only the assigned courier can start transit");
        }
        move(new DeliveryStatus[]{DeliveryStatus.DISPATCHED}, DeliveryStatus.IN_TRANSIT);
    }

    /**
     * Generates a HANDOVER code issued by courier or customer.
     */
    public String issueHandoverCode(String by, CodeService codes) {
        boolean isCourier = this.courierId != null && (this.courierId.equals(by) || "COURIER".equalsIgnoreCase(by));
        boolean isCustomer = this.customerId.equals(by) || "CUSTOMER".equalsIgnoreCase(by);
        if (!isCourier && !isCustomer) {
            throw new IllegalArgumentException("Only assigned courier or customer can issue handover code");
        }
        if (this.status != DeliveryStatus.IN_TRANSIT) {
            throw new IllegalStateException("Handover code can only be issued when order is IN_TRANSIT");
        }
        this.handoverToken = codes.issue("HANDOVER", this.orderId, by);
        return this.handoverToken;
    }

    /**
     * IN_TRANSIT -> HANDOVER_STARTED
     * Scanned by the other party at the drop-off location (GPS <= 100m).
     * Burns the code atomically. Handover scan ALONE does NOT settle funds!
     */
    public ScanResult startHandover(String token, String scannedBy, GeoPoint gps, CodeService codes, Instant now) {
        if (this.status != DeliveryStatus.IN_TRANSIT) {
            return ScanResult.failure("Order is not currently in transit");
        }
        CodeService.VerificationResult v = codes.verify(token, now);
        if (!v.ok()) {
            return ScanResult.failure(v.reason());
        }
        if (!"HANDOVER".equals(v.payload().k()) || !this.orderId.equals(v.payload().oid())) {
            return ScanResult.failure("Invalid handover token for this order");
        }
        // Verify opposite party scanned
        if (v.payload().by().equalsIgnoreCase(scannedBy)) {
            return ScanResult.failure("Token must be scanned by the opposing party");
        }

        // GPS Geofence Check (INV-7 <= 100m)
        double distance = GeofenceValidator.distanceMeters(gps, this.destination);
        if (distance > this.scanRadiusMeters) {
            return ScanResult.failure("Not at the delivery dropoff location (" + Math.round(distance) + "m > " + this.scanRadiusMeters + "m)");
        }

        // Burn the single-use token atomically
        if (!codes.use(v.payload())) {
            return ScanResult.failure("Handover code already used");
        }

        this.status = DeliveryStatus.HANDOVER_STARTED;
        return ScanResult.success();
    }

    public ScanResult startHandover(String token, String scannedBy, GeoPoint gps, CodeService codes) {
        return startHandover(token, scannedBy, gps, codes, Instant.now());
    }

    /**
     * HANDOVER_STARTED -> APPROVED
     * Customer visually inspects item photo and physically received goods, then formally approves payout.
     */
    public void approve(String byCustomerId) {
        if (!this.customerId.equals(byCustomerId)) {
            throw new IllegalArgumentException("Only the customer can approve delivery");
        }
        move(new DeliveryStatus[]{DeliveryStatus.HANDOVER_STARTED}, DeliveryStatus.APPROVED);
    }

    /**
     * HANDOVER_STARTED -> DISPUTED
     * Customer identifies mismatch between photo / physical item.
     */
    public void dispute(String byCustomerId, String reason) {
        if (!this.customerId.equals(byCustomerId)) {
            throw new IllegalArgumentException("Only the customer can dispute delivery");
        }
        move(new DeliveryStatus[]{DeliveryStatus.HANDOVER_STARTED}, DeliveryStatus.DISPUTED);
        this.disputeReason = reason;
    }

    /**
     * APPROVED -> SETTLED
     * Executes atomic split payout against balance-service reserve.
     */
    public List<Split> settle(String merchantAccountId, String courierAccountId, String platformAccountId) {
        if (merchantAccountId == null || merchantAccountId.isBlank()
                || courierAccountId == null || courierAccountId.isBlank()
                || platformAccountId == null || platformAccountId.isBlank()) {
            throw new IllegalArgumentException("Settlement beneficiary account IDs cannot be null or blank");
        }
        if (merchantAccountId.equals(this.customerId)
                || (this.courierId != null && merchantAccountId.equals(this.courierId))
                || merchantAccountId.equals(courierAccountId)) {
            throw new IllegalArgumentException("INV-2 Beneficiary Lockdown: Invalid merchant settlement account");
        }
        move(new DeliveryStatus[]{DeliveryStatus.APPROVED}, DeliveryStatus.SETTLED);
        return List.of(
                new Split(merchantAccountId, this.fees.itemTotal(), "items"),
                new Split(courierAccountId, this.fees.deliveryFee(), "delivery"),
                new Split(platformAccountId, this.fees.serviceFee(), "service_fee")
        );
    }

    // ==========================================
    // Cancellation Workflows
    // ==========================================

    public String cancelByCustomer() {
        move(new DeliveryStatus[]{DeliveryStatus.REQUESTED, DeliveryStatus.RESERVED}, DeliveryStatus.CANCELLED);
        return this.reserveId;
    }

    public void requestCancel(String byCustomerId) {
        if (!this.customerId.equals(byCustomerId)) {
            throw new IllegalArgumentException("Only the customer can request cancellation");
        }
        move(new DeliveryStatus[]{
                DeliveryStatus.ACCEPTED,
                DeliveryStatus.ASSIGNED,
                DeliveryStatus.PICKUP_PREPARED,
                DeliveryStatus.DISPATCHED,
                DeliveryStatus.IN_TRANSIT
        }, DeliveryStatus.CANCEL_REQUESTED);
    }

    public String approveCancel(String by) {
        if (!"MERCHANT".equalsIgnoreCase(by) && !this.merchantId.equals(by)) {
            throw new IllegalArgumentException("Only the merchant can approve cancellation");
        }
        move(new DeliveryStatus[]{DeliveryStatus.CANCEL_REQUESTED}, DeliveryStatus.CANCELLED);
        return this.reserveId;
    }

    // Legacy compatibility methods hardened to enforce INV-7 state machine
    public void pickUp(String courierId) {
        if (courierId == null || courierId.isBlank()) {
            throw new IllegalArgumentException("courierId cannot be null or blank");
        }
        if (this.courierId != null && !this.courierId.equals(courierId)) {
            throw new IllegalArgumentException("Courier does not match assigned courier");
        }
        move(new DeliveryStatus[]{DeliveryStatus.DISPATCHED}, DeliveryStatus.IN_TRANSIT);
        this.courierId = courierId;
    }

    public ScanResult scanDelivery(String token, String payerId, GeoPoint gps, DeliveryQR qr, Instant now) {
        if (this.status != DeliveryStatus.IN_TRANSIT) {
            return ScanResult.failure("Order is not currently in transit");
        }
        if (!this.customerId.equals(payerId)) {
            return ScanResult.failure("Only the payer can confirm delivery");
        }
        DeliveryQR.VerificationResult v = qr.verify(token, now);
        if (!v.ok()) {
            return ScanResult.failure(v.reason());
        }
        if (!v.payload().oid().equals(this.orderId)) {
            return ScanResult.failure("Code is for a different order");
        }
        double distance = GeofenceValidator.distanceMeters(gps, this.destination);
        if (distance > this.scanRadiusMeters) {
            return ScanResult.failure("Not at the delivery location");
        }
        if (!qr.use(v.payload())) {
            return ScanResult.failure("Code already used");
        }
        // INV-7: Handover scan transitions to HANDOVER_STARTED; explicit approve() is still required
        this.status = DeliveryStatus.HANDOVER_STARTED;
        return ScanResult.success();
    }

    public ScanResult scanDelivery(String token, String payerId, GeoPoint gps, DeliveryQR qr) {
        return scanDelivery(token, payerId, gps, qr, Instant.now());
    }
}
