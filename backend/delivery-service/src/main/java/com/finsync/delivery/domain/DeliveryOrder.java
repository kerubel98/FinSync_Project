package com.finsync.delivery.domain;

import com.finsync.common.domain.Money;

import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;

/**
 * DeliveryOrder Aggregate Root (INV-7 Pre-Consumption Escrow, OCP state machine).
 * Enforces strict order of checks before burning delivery codes.
 */
public class DeliveryOrder {
    private final String orderId;
    private final String payerId;
    private final String merchantId;
    private final Fees fees;
    private final GeoPoint destination;
    private final double scanRadiusMeters;

    private DeliveryStatus status;
    private FundLock lock;
    private String qrToken;
    private String providerId;

    public DeliveryOrder(String payerId, String merchantId, Fees fees, GeoPoint destination, double scanRadiusMeters, String orderId) {
        if (payerId == null || payerId.isBlank()) throw new IllegalArgumentException("payerId cannot be null or blank");
        if (merchantId == null || merchantId.isBlank()) throw new IllegalArgumentException("merchantId cannot be null or blank");
        if (fees == null) throw new IllegalArgumentException("fees cannot be null");
        if (destination == null) throw new IllegalArgumentException("destination cannot be null");

        this.payerId = payerId;
        this.merchantId = merchantId;
        this.fees = fees;
        this.destination = destination;
        this.scanRadiusMeters = scanRadiusMeters > 0 ? scanRadiusMeters : 100.0;
        this.orderId = orderId != null ? orderId : UUID.randomUUID().toString();
        this.status = DeliveryStatus.REQUESTED;
    }

    public DeliveryOrder(String payerId, String merchantId, Fees fees, GeoPoint destination) {
        this(payerId, merchantId, fees, destination, 100.0, null);
    }

    public static DeliveryOrder rehydrate(
            String orderId,
            String payerId,
            String merchantId,
            Fees fees,
            GeoPoint destination,
            double scanRadiusMeters,
            DeliveryStatus status,
            String providerId,
            String qrToken,
            FundLock lock
    ) {
        DeliveryOrder order = new DeliveryOrder(payerId, merchantId, fees, destination, scanRadiusMeters, orderId);
        order.status = status;
        order.providerId = providerId;
        order.qrToken = qrToken;
        order.lock = lock;
        return order;
    }

    public String getOrderId() { return orderId; }
    public String getPayerId() { return payerId; }
    public String getMerchantId() { return merchantId; }
    public Fees getFees() { return fees; }
    public GeoPoint getDestination() { return destination; }
    public double getScanRadiusMeters() { return scanRadiusMeters; }
    public DeliveryStatus getStatus() { return status; }
    public FundLock getLock() { return lock; }
    public String getQrToken() { return qrToken; }
    public String getProviderId() { return providerId; }

    public Money getLockAmount() {
        return fees.total();
    }

    public boolean isVisibleToProviders() {
        return status == DeliveryStatus.MERCHANT_CONFIRMED;
    }

    private void move(DeliveryStatus[] from, DeliveryStatus to) {
        boolean valid = Arrays.asList(from).contains(this.status);
        if (!valid) {
            throw new IllegalStateException("Illegal transition " + this.status + " -> " + to);
        }
        this.status = to;
    }

    public void confirmLock(FundLock lock) {
        if (lock.getStatus() != LockStatus.LOCKED) {
            throw new IllegalStateException("Funds are not locked");
        }
        if (!lock.getPayerId().equals(this.payerId)) {
            throw new IllegalArgumentException("Lock belongs to a different payer");
        }
        if (!lock.getAmount().equals(this.getLockAmount())) {
            throw new IllegalArgumentException("Locked amount must equal item price plus delivery and service fees");
        }
        move(new DeliveryStatus[]{DeliveryStatus.REQUESTED}, DeliveryStatus.FUNDS_LOCKED);
        this.lock = lock;
    }

    public void merchantConfirm(DeliveryQR qr, Instant now) {
        move(new DeliveryStatus[]{DeliveryStatus.FUNDS_LOCKED}, DeliveryStatus.MERCHANT_CONFIRMED);
        this.qrToken = qr.issue(this.orderId, 24 * 3600, now);
    }

    public void merchantConfirm(DeliveryQR qr) {
        merchantConfirm(qr, Instant.now());
    }

    public void pickUp(String providerId) {
        if (providerId == null || providerId.isBlank()) {
            throw new IllegalArgumentException("providerId cannot be blank");
        }
        move(new DeliveryStatus[]{DeliveryStatus.MERCHANT_CONFIRMED}, DeliveryStatus.PICKED_UP);
        this.providerId = providerId;
    }

    /**
     * Order of checks matters (INV-7): the code is ONLY burned after every other check passes.
     */
    public ScanResult scanDelivery(String token, String payerId, GeoPoint gps, DeliveryQR qr, Instant now) {
        if (this.status != DeliveryStatus.PICKED_UP) {
            return ScanResult.failure("Order is not out for delivery");
        }
        if (!this.payerId.equals(payerId)) {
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
        this.status = DeliveryStatus.DELIVERED;
        return ScanResult.success();
    }

    public ScanResult scanDelivery(String token, String payerId, GeoPoint gps, DeliveryQR qr) {
        return scanDelivery(token, payerId, gps, qr, Instant.now());
    }

    public List<Split> settle(String merchantAccountId, String providerAccountId, String platformAccountId) {
        move(new DeliveryStatus[]{DeliveryStatus.DELIVERED}, DeliveryStatus.SETTLED);
        if (this.lock != null) {
            this.lock.setStatus(LockStatus.SETTLED);
        }
        return List.of(
                new Split(merchantAccountId, this.fees.itemTotal(), "item"),
                new Split(providerAccountId, this.fees.deliveryFee(), "delivery"),
                new Split(platformAccountId, this.fees.serviceFee(), "service fee")
        );
    }

    public FundLock cancelByPayer() {
        move(new DeliveryStatus[]{DeliveryStatus.REQUESTED, DeliveryStatus.FUNDS_LOCKED}, DeliveryStatus.CANCELLED);
        return this.lock;
    }

    public void requestCancel(String byPayerId) {
        if (!this.payerId.equals(byPayerId)) {
            throw new IllegalArgumentException("Only the payer can request cancellation");
        }
        move(new DeliveryStatus[]{DeliveryStatus.MERCHANT_CONFIRMED, DeliveryStatus.PICKED_UP}, DeliveryStatus.CANCEL_REQUESTED);
    }

    public FundLock approveCancel(String by) {
        if (!"MERCHANT".equalsIgnoreCase(by)) {
            throw new IllegalArgumentException("Only the merchant can approve a cancellation");
        }
        move(new DeliveryStatus[]{DeliveryStatus.CANCEL_REQUESTED}, DeliveryStatus.CANCELLED);
        return this.lock;
    }
}
