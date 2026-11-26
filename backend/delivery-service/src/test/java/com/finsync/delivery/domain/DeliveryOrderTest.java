package com.finsync.delivery.domain;

import com.finsync.common.domain.Money;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class DeliveryOrderTest {

    private GeoPoint destination;
    private Fees fees;
    private DeliveryQR deliveryQR;
    private INonceStore nonceStore;

    @BeforeEach
    void setUp() {
        destination = new GeoPoint(9.03, 38.74);
        fees = new Fees(Money.of("300.00"), Money.of("50.00"), Money.of("10.00"));
        nonceStore = new InMemoryNonceStore();
        deliveryQR = new DeliveryQR("test-secret-key", nonceStore);
    }

    private FundLock createLock(String payerId, Money amount) {
        return new FundLock("lock-123", payerId, "ref-1", amount, Instant.now().plusSeconds(3600));
    }

    private DeliveryOrder setupPickedUpOrder() {
        DeliveryOrder order = new DeliveryOrder("payer-1", "merchant-1", fees, destination);
        order.confirmLock(createLock("payer-1", Money.of("360.00")));
        order.merchantConfirm(deliveryQR);
        order.pickUp("courier-1");
        return order;
    }

    @Test
    void testLockMustCoverTotalFees() {
        DeliveryOrder order = new DeliveryOrder("payer-1", "merchant-1", fees, destination);
        assertEquals(Money.of("360.00"), order.getLockAmount());

        assertThrows(IllegalArgumentException.class, () ->
                order.confirmLock(createLock("payer-1", Money.of("300.00")))
        );
        assertThrows(IllegalArgumentException.class, () ->
                order.confirmLock(createLock("other-payer", Money.of("360.00")))
        );
    }

    @Test
    void testProviderVisibilityTransitions() {
        DeliveryOrder order = new DeliveryOrder("payer-1", "merchant-1", fees, destination);
        order.confirmLock(createLock("payer-1", Money.of("360.00")));
        assertFalse(order.isVisibleToProviders());

        order.merchantConfirm(deliveryQR);
        assertTrue(order.isVisibleToProviders());

        order.pickUp("courier-1");
        assertFalse(order.isVisibleToProviders());
    }

    @Test
    void testHappyPathScanAndSettlement() {
        DeliveryOrder order = setupPickedUpOrder();
        ScanResult res = order.scanDelivery(order.getQrToken(), "payer-1", destination, deliveryQR);
        assertTrue(res.ok());
        assertEquals(DeliveryStatus.DELIVERED, order.getStatus());

        List<Split> splits = order.settle("merchant-acc", "courier-acc", "platform-acc");
        assertEquals(DeliveryStatus.SETTLED, order.getStatus());
        assertEquals(3, splits.size());

        Money totalSplit = splits.stream().map(Split::amount).reduce(Money.ZERO, Money::plus);
        assertEquals(order.getLockAmount(), totalSplit);
    }

    @Test
    void testGeofenceRejectionDoesNotBurnToken() {
        DeliveryOrder order = setupPickedUpOrder();
        GeoPoint farLocation = new GeoPoint(9.10, 38.90);

        ScanResult farRes = order.scanDelivery(order.getQrToken(), "payer-1", farLocation, deliveryQR);
        assertFalse(farRes.ok());
        assertEquals("Not at the delivery location", farRes.reason());

        ScanResult validRes = order.scanDelivery(order.getQrToken(), "payer-1", destination, deliveryQR);
        assertTrue(validRes.ok());
    }

    @Test
    void testPayerIdentityEnforcedAndReplayBlocked() {
        DeliveryOrder order = setupPickedUpOrder();

        ScanResult nonPayerRes = order.scanDelivery(order.getQrToken(), "intruder", destination, deliveryQR);
        assertFalse(nonPayerRes.ok());

        ScanResult successRes = order.scanDelivery(order.getQrToken(), "payer-1", destination, deliveryQR);
        assertTrue(successRes.ok());

        ScanResult replayRes = order.scanDelivery(order.getQrToken(), "payer-1", destination, deliveryQR);
        assertFalse(replayRes.ok());
    }

    @Test
    void testCancellationLifecycle() {
        DeliveryOrder o1 = new DeliveryOrder("payer-1", "merchant-1", fees, destination);
        o1.confirmLock(createLock("payer-1", Money.of("360.00")));
        assertNotNull(o1.cancelByPayer());
        assertEquals(DeliveryStatus.CANCELLED, o1.getStatus());

        DeliveryOrder o2 = new DeliveryOrder("payer-1", "merchant-1", fees, destination);
        o2.confirmLock(createLock("payer-1", Money.of("360.00")));
        o2.merchantConfirm(deliveryQR);

        assertThrows(IllegalStateException.class, o2::cancelByPayer);

        o2.requestCancel("payer-1");
        assertThrows(IllegalArgumentException.class, () -> o2.approveCancel("PAYER"));

        assertNotNull(o2.approveCancel("MERCHANT"));
        assertEquals(DeliveryStatus.CANCELLED, o2.getStatus());
    }
}
