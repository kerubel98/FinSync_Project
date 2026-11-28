package com.finsync.delivery.domain;

import com.finsync.common.domain.Money;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class DeliveryOrderTest {

    private GeoPoint destination;
    private Fees fees;
    private CodeService codeService;
    private INonceStore nonceStore;
    private Place pickup;
    private Place dropoff;
    private Item item;

    @BeforeEach
    void setUp() {
        destination = new GeoPoint(9.03, 38.74);
        fees = new Fees(Money.of("300.00"), Money.of("50.00"), Money.of("10.00"));
        nonceStore = new InMemoryNonceStore();
        codeService = new CodeService("test-secret-key", nonceStore);
        pickup = new Place("Bole", "Merchant Store, Bole Rd", "+251911000000");
        dropoff = new Place("Kazanchis", "Customer Home 4B", "+251911999999");
        item = new Item("Smart Watch", 0.5, "https://cdn.finsync.com/items/sw1.png");
    }

    private DeliveryOrder createOrder() {
        return new DeliveryOrder(
                "order-101",
                "customer-1",
                "merchant-1",
                pickup,
                dropoff,
                destination,
                item,
                fees,
                100.0
        );
    }

    @Test
    void testFullV21DeliveryLifecycleHappyPath() {
        DeliveryOrder order = createOrder();
        assertEquals(DeliveryStatus.REQUESTED, order.getStatus());

        // 1. Reserve funds
        order.reserve("res-999", "customer-1", Money.of("360.00"));
        assertEquals(DeliveryStatus.RESERVED, order.getStatus());
        assertEquals("res-999", order.getReserveId());

        // 2. Merchant Accept
        order.accept("MERCHANT");
        assertEquals(DeliveryStatus.ACCEPTED, order.getStatus());

        // 3. Privacy: Unassigned Courier Portal View
        Map<String, Object> portal = order.portalView();
        assertEquals("Bole", portal.get("pickupArea"));
        assertEquals("Kazanchis", portal.get("dropoffArea"));
        assertEquals(Money.of("50.00").getAmount(), portal.get("courierFee"));
        assertNull(portal.get("dropoffAddress"));

        // 4. Courier Assign
        order.assign("courier-1");
        assertEquals(DeliveryStatus.ASSIGNED, order.getStatus());

        // 5. Privacy: Assigned Courier View before dispatch masks dropoff address
        Map<String, Object> courierViewPre = order.courierView("courier-1");
        Place maskedDropoff = (Place) courierViewPre.get("dropoff");
        assertEquals("Shown after dispatch", maskedDropoff.address());

        // 6. Courier prepares pickup with photo proof & item ID
        ItemPhoto photo = new ItemPhoto("https://cdn.finsync.com/proof/p1.jpg", "ITEM-101");
        String pickupToken = order.preparePickup("courier-1", photo, codeService);
        assertEquals(DeliveryStatus.PICKUP_PREPARED, order.getStatus());
        assertNotNull(pickupToken);

        // 7. Merchant scans courier's pickup QR to dispatch
        ScanResult dispatchResult = order.dispatch(pickupToken, "merchant-1", codeService);
        assertTrue(dispatchResult.ok());
        assertEquals(DeliveryStatus.DISPATCHED, order.getStatus());

        // 8. Privacy: Assigned Courier View after dispatch reveals full address
        Map<String, Object> courierViewPost = order.courierView("courier-1");
        Place realDropoff = (Place) courierViewPost.get("dropoff");
        assertEquals("Customer Home 4B", realDropoff.address());

        // 9. Courier starts transit
        order.startTransit("courier-1");
        assertEquals(DeliveryStatus.IN_TRANSIT, order.getStatus());

        // 10. Issue Handover Code (issued by courier, scanned by customer)
        String handoverToken = order.issueHandoverCode("COURIER", codeService);
        assertNotNull(handoverToken);

        // 11. Customer scans handover code at destination (GPS <= 100m)
        ScanResult handoverResult = order.startHandover(handoverToken, "CUSTOMER", destination, codeService);
        assertTrue(handoverResult.ok());
        assertEquals(DeliveryStatus.HANDOVER_STARTED, order.getStatus());

        // 12. Invariant-7 Gate: Handover scan ALONE must NOT allow settlement!
        assertThrows(IllegalStateException.class, () ->
                order.settle("merchant-acc", "courier-acc", "platform-acc")
        );

        // 13. Customer visually approves item against courier photo
        order.approve("customer-1");
        assertEquals(DeliveryStatus.APPROVED, order.getStatus());

        // 14. Payout settlement is now authorized
        List<Split> splits = order.settle("merchant-acc", "courier-acc", "platform-acc");
        assertEquals(DeliveryStatus.SETTLED, order.getStatus());
        assertEquals(3, splits.size());
        assertEquals(Money.of("300.00"), splits.get(0).amount());
        assertEquals(Money.of("50.00"), splits.get(1).amount());
        assertEquals(Money.of("10.00"), splits.get(2).amount());
    }

    @Test
    void testGeofenceViolationRejectsHandover() {
        DeliveryOrder order = createOrder();
        order.reserve("res-1", "customer-1", Money.of("360.00"));
        order.accept("MERCHANT");
        order.assign("courier-1");
        ItemPhoto photo = new ItemPhoto("photo-url", "ITM-99");
        String pToken = order.preparePickup("courier-1", photo, codeService);
        order.dispatch(pToken, "merchant-1", codeService);
        order.startTransit("courier-1");

        String hToken = order.issueHandoverCode("COURIER", codeService);
        GeoPoint farLocation = new GeoPoint(9.15, 38.85); // > 10 km away

        ScanResult farRes = order.startHandover(hToken, "CUSTOMER", farLocation, codeService);
        assertFalse(farRes.ok());
        assertTrue(farRes.reason().contains("Not at the delivery dropoff location"));

        // Verify token was NOT consumed by the failed geofence check
        ScanResult validRes = order.startHandover(hToken, "CUSTOMER", destination, codeService);
        assertTrue(validRes.ok());
        assertEquals(DeliveryStatus.HANDOVER_STARTED, order.getStatus());
    }

    @Test
    void testDisputeFlow() {
        DeliveryOrder order = createOrder();
        order.reserve("res-1", "customer-1", Money.of("360.00"));
        order.accept("MERCHANT");
        order.assign("courier-1");
        ItemPhoto photo = new ItemPhoto("photo-url", "ITM-99");
        String pToken = order.preparePickup("courier-1", photo, codeService);
        order.dispatch(pToken, "merchant-1", codeService);
        order.startTransit("courier-1");
        String hToken = order.issueHandoverCode("COURIER", codeService);
        order.startHandover(hToken, "CUSTOMER", destination, codeService);

        // Customer disputes damaged/wrong item
        order.dispute("customer-1", "Item damaged on arrival, glass cracked");
        assertEquals(DeliveryStatus.DISPUTED, order.getStatus());
        assertEquals("Item damaged on arrival, glass cracked", order.getDisputeReason());

        // Settlement cannot occur when disputed
        assertThrows(IllegalStateException.class, () ->
                order.settle("m-acc", "c-acc", "p-acc")
        );
    }

    @Test
    void testItemPhotoValidation() {
        assertThrows(IllegalArgumentException.class, () -> new ItemPhoto("", "VALID-1"));
        assertThrows(IllegalArgumentException.class, () -> new ItemPhoto("url", ""));
        assertThrows(IllegalArgumentException.class, () -> new ItemPhoto("url", "TOO-LONG-ID-123456789"));
        assertDoesNotThrow(() -> new ItemPhoto("https://cdn.com/p.jpg", "A-123-Z"));
    }

    @Test
    void testReserveValidatesBeforeMutatingState() {
        DeliveryOrder order = createOrder();
        assertThrows(IllegalArgumentException.class, () ->
                order.reserve("res-1", "wrong-payer", Money.of("360.00")));
        assertEquals(DeliveryStatus.REQUESTED, order.getStatus());

        assertThrows(IllegalArgumentException.class, () ->
                order.reserve("res-1", "customer-1", Money.of("100.00")));
        assertEquals(DeliveryStatus.REQUESTED, order.getStatus());
    }

    @Test
    void testSettleRejectsInvalidOrConflictingBeneficiaries() {
        DeliveryOrder order = createOrder();
        order.reserve("res-1", "customer-1", Money.of("360.00"));
        order.accept("MERCHANT");
        order.assign("courier-1");
        String pToken = order.preparePickup("courier-1", new ItemPhoto("https://cdn.com/p.jpg", "A-1"), codeService);
        order.dispatch(pToken, "merchant-1", codeService);
        order.startTransit("courier-1");
        String hToken = order.issueHandoverCode("COURIER", codeService);
        order.startHandover(hToken, "CUSTOMER", destination, codeService);
        order.approve("customer-1");

        assertThrows(IllegalArgumentException.class, () ->
                order.settle("customer-1", "courier-acc", "platform-acc"));
        assertThrows(IllegalArgumentException.class, () ->
                order.settle("same-acc", "same-acc", "platform-acc"));
        assertEquals(DeliveryStatus.APPROVED, order.getStatus());
    }
}
