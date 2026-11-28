import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:finsync_mobile/core/crypto/asymmetric_qr_verifier.dart';
import 'package:finsync_mobile/core/network/api_client.dart';

void main() {
  group('Live Containerized Backend End-to-End Integration Tests', () {
    final client = ApiClient(
      paymentBaseUrl: 'http://localhost:3003',
      merchantBaseUrl: 'http://localhost:3004',
      deliveryBaseUrl: 'http://localhost:3006',
      bankBaseUrl: 'http://localhost:3002',
    );

    test('All 8 Java Spring Boot microservice health endpoints are UP in Docker', () async {
      final ports = [3001, 3002, 3003, 3004, 3005, 3006, 3007, 3008];

      for (final port in ports) {
        final resp = await http.get(Uri.parse('http://localhost:$port/health'));
        expect(resp.statusCode, equals(200), reason: 'Port $port failed with status ${resp.statusCode}');
        final body = jsonDecode(resp.body) as Map<String, dynamic>;
        expect(body['status'], equals('UP'), reason: 'Port $port reported unhealthy');
      }
    });

    test('Live Bank-Locked Balance TopUp and Account Query on balance-service (:3008)', () async {
      final userId = 'payer-eth-${DateTime.now().millisecondsSinceEpoch}';
      final topUpResult = await client.topUpBalance(
        userId: userId,
        bankAccountId: 'acc-cbe-88',
        bankRef: 'REF-BANK-888',
        amount: 1000.0,
      );
      expect(topUpResult['status'], equals('LOCKED'));
      expect(topUpResult['lockId'], isNotEmpty);

      final account = await client.fetchBalanceAccount(userId);
      expect(account['userId'], equals(userId));
      expect(account['total'], equals(1000.0));
      expect(account['available'], equals(1000.0));
      expect(account['reserved'], equals(0.0));
      expect(account['needsAttention'], isFalse);
    });

    test('Live NIST P-256 Public Key Retrieval and Mobile Verifier Initialization', () async {
      final pem = await client.fetchPublicKey();
      expect(pem, contains('-----BEGIN PUBLIC KEY-----'));
      expect(pem, contains('-----END PUBLIC KEY-----'));

      final verifier = AsymmetricQRVerifier.fromPem(pem);
      expect(verifier.publicKey, isNotNull);
      expect(verifier.domainParams.curve.fieldSize, equals(256));
    });

    test('Live Till Session Lifecycle on merchant-service (:3004)', () async {
      final tin = 'TIN-${DateTime.now().millisecondsSinceEpoch}';

      // 1. Register merchant
      final regResp = await http.post(
        Uri.parse('http://localhost:3004/api/v1/merchants'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'ownerUserId': 'owner-123',
          'tin': tin,
          'kind': 'PHYSICAL',
          'accounts': [
            {'accountId': 'acc-1', 'bankCode': 'CBE', 'maskedNumber': '100012345678'}
          ],
        }),
      );
      expect(regResp.statusCode, equals(201));
      final regData = jsonDecode(regResp.body);
      final merchantId = regData['merchantId'] as String;
      expect(merchantId, isNotEmpty);

      // 2. Onboard cashier
      final onboardResp = await http.post(
        Uri.parse('http://localhost:3004/api/v1/merchants/$merchantId/cashiers'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({'userId': 'cashier-1'}),
      );
      expect(onboardResp.statusCode, equals(201));
      final cashierData = jsonDecode(onboardResp.body);
      final cashierId = cashierData['cashierId'] as String;
      expect(cashierId, isNotEmpty);

      // 3. Open till session with 500 ETB float
      final openResult = await client.openTillSession(
        merchantId: merchantId,
        cashierId: cashierId,
        registerId: 'reg-01',
        openingFloat: 500.0,
      );
      final sessionId = openResult['sessionId'] as String;
      expect(sessionId, isNotEmpty);
      expect(openResult['status'], equals('OPEN'));

      // 4. Record cash drop of 150 ETB
      final dropResult = await client.recordTillTransaction(
        merchantId: merchantId,
        sessionId: sessionId,
        type: 'CASH_DROP',
        amount: 150.0,
        reference: 'Midday Safe Drop',
      );
      expect(dropResult['session']['expectedCash'], equals(350.0));

      // 5. Close till session with exact counted cash 350 ETB
      final closeResult = await client.closeTillSession(
        merchantId: merchantId,
        sessionId: sessionId,
        countedCash: 350.0,
      );
      expect(closeResult['status'], equals('BALANCED'));
      expect(closeResult['cashVariance'] ?? closeResult['variance'], equals(0.0));
      expect(closeResult['countedCash'], equals(350.0));
    });

    test('Live Delivery Escrow Hold & Geofence Pre-Consumption Gate on delivery-service (:3006)', () async {
      // 1. Create delivery order with bank hold
      final createResp = await http.post(
        Uri.parse('http://localhost:3006/api/v1/deliveries'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'payerId': 'payer-bo-1',
          'merchantId': 'merch-bo-1',
          'fees': {
            'itemTotal': 300.0,
            'deliveryFee': 50.0,
            'serviceFee': 10.0,
          },
          'destination': {
            'lat': 8.9956,
            'lng': 38.7891,
          },
          'scanRadiusMeters': 100.0,
        }),
      );
      expect(createResp.statusCode, equals(201));
      final orderData = jsonDecode(createResp.body);
      final orderId = orderData['orderId'] as String;
      expect(orderData['status'], isIn(['RESERVED', 'FUNDS_LOCKED']));
      expect(orderData['lockAmount'], equals(360.0));

      // 2. Merchant confirm -> issues QR
      final confirmResp = await http.post(
        Uri.parse('http://localhost:3006/api/v1/deliveries/$orderId/merchant-confirm'),
      );
      expect(confirmResp.statusCode, equals(200));
      final confirmData = jsonDecode(confirmResp.body);
      final qrToken = confirmData['qrToken'] as String;
      expect(qrToken, isNotEmpty);

      // 3. Courier pickup
      final pickupResp = await http.post(
        Uri.parse('http://localhost:3006/api/v1/deliveries/$orderId/pickup'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({'providerId': 'courier-abebe'}),
      );
      expect(pickupResp.statusCode, equals(200));

      // 4. Distant scan (> 100m away at Kazanchis) -> REJECTED, code not burned
      final distantScanResp = await http.post(
        Uri.parse('http://localhost:3006/api/v1/deliveries/$orderId/scan'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'token': qrToken,
          'payerId': 'payer-bo-1',
          'gps': {'lat': 9.0150, 'lng': 38.7750},
        }),
      );
      expect(distantScanResp.statusCode, equals(400));
      expect(jsonDecode(distantScanResp.body)['error'], contains('Not at the delivery location'));

      // 5. Nearby scan (within 100m Bole destination) -> ACCEPTED & DELIVERED
      final nearScanResp = await http.post(
        Uri.parse('http://localhost:3006/api/v1/deliveries/$orderId/scan'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'token': qrToken,
          'payerId': 'payer-bo-1',
          'gps': {'lat': 8.9957, 'lng': 38.7892},
        }),
      );
      expect(nearScanResp.statusCode, equals(200));
      expect(jsonDecode(nearScanResp.body)['delivered'], isTrue);

      // 6. Settle split payment
      final settleResp = await http.post(
        Uri.parse('http://localhost:3006/api/v1/deliveries/$orderId/settle'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'merchantAccountId': 'merch-bank-acc',
          'providerAccountId': 'courier-bank-acc',
          'platformAccountId': 'finsync-bank-acc',
        }),
      );
      expect(settleResp.statusCode, equals(200));
      expect(jsonDecode(settleResp.body)['status'], equals('SETTLED'));
    });

    test('Live FinSync v2.1 Delivery Lifecycle: Item Photo, Dispatch QR, Privacy Views, Visual Approval Gate, BalanceReserve Split Settlement', () async {
      final customerId = 'cust-v21-${DateTime.now().millisecondsSinceEpoch}';
      final merchantId = 'merch-v21-store';
      final courierId = 'courier-abebe-v21';

      // 1. Top-up customer bank-locked balance on balance-service (:3008)
      final topUp = await client.topUpBalance(
        userId: customerId,
        bankAccountId: 'acc-cbe-payer',
        bankRef: 'REF-TOPUP-999',
        amount: 500.0,
      );
      expect(topUp['status'], equals('LOCKED'));

      // 2. Request delivery order with autoReserve: true on delivery-service (:3006)
      // Fees: Item = 200, Delivery = 40, Service = 10 -> Total = 250 ETB
      final orderRes = await client.requestDeliveryOrder(
        customerId: customerId,
        merchantId: merchantId,
        itemTotal: 200.0,
        deliveryFee: 40.0,
        serviceFee: 10.0,
        lat: 8.9957,
        lng: 38.7892,
        pickupArea: 'Bole Medhanialem',
        dropoffArea: 'Kazanchis St',
        itemName: 'Leather Shoes',
        autoReserve: true,
      );
      final orderId = orderRes['orderId'] as String;
      expect(orderId, isNotEmpty);
      expect(orderRes['status'], equals('RESERVED'));
      expect(orderRes['reserveId'], isNotEmpty);

      // Verify balance-service has held the reserve: 250 reserved, 250 available
      final balPre = await client.fetchBalanceAccount(customerId);
      expect(balPre['total'], equals(500.0));
      expect(balPre['reserved'], equals(250.0));
      expect(balPre['available'], equals(250.0));

      // 3. Merchant accepts the order -> ACCEPTED
      final acceptRes = await client.acceptDeliveryOrder(orderId);
      expect(acceptRes['status'], equals('ACCEPTED'));

      // 4. Privacy: Unassigned Courier Portal View (shows areas & fee only; recipient address hidden)
      final portalView = await client.fetchDeliveryPortalView(orderId);
      expect(portalView['pickupArea'], equals('Bole Medhanialem'));
      expect(portalView['dropoffArea'], equals('Kazanchis St'));
      expect(portalView['courierFee'], equals(40.0));
      expect(portalView.containsKey('dropoffAddress'), isFalse);

      // 5. Courier assigns the order -> ASSIGNED
      final assignRes = await client.assignDeliveryCourier(orderId, courierId);
      expect(assignRes['status'], equals('ASSIGNED'));

      // 6. Privacy: Assigned Courier View before dispatch (dropoff address masked!)
      final courierPre = await client.fetchDeliveryCourierView(orderId, courierId);
      final dropoffPre = courierPre['dropoff'] as Map<String, dynamic>;
      expect(dropoffPre['address'], equals('Shown after dispatch'));

      // 7. Courier prepares pickup with ItemPhoto (photo proof + 1-12 char alphanumeric itemId)
      final prepareRes = await client.prepareDeliveryPickup(
        orderId: orderId,
        courierId: courierId,
        photoRef: 'https://cdn.finsync.et/photos/shoes-item-1.jpg',
        itemId: 'SHOE-001',
      );
      expect(prepareRes['status'], equals('PICKUP_PREPARED'));
      final pickupToken = prepareRes['pickupToken'] as String;
      expect(pickupToken, isNotEmpty);

      // 8. Merchant scans courier's pickup QR to dispatch package -> DISPATCHED
      final dispatchRes = await client.dispatchDeliveryOrder(
        orderId: orderId,
        token: pickupToken,
        scannedByMerchantId: merchantId,
      );
      expect(dispatchRes['status'], equals('DISPATCHED'));
      expect(dispatchRes['dispatched'], isTrue);

      // 9. Privacy: Assigned Courier View after dispatch now reveals full dropoff address!
      final courierPost = await client.fetchDeliveryCourierView(orderId, courierId);
      final dropoffPost = courierPost['dropoff'] as Map<String, dynamic>;
      expect(dropoffPost['address'], equals('Kazanchis Apt 5B'));

      // 10. Courier starts transit -> IN_TRANSIT
      final transitRes = await client.startDeliveryTransit(orderId, courierId);
      expect(transitRes['status'], equals('IN_TRANSIT'));

      // 11. Courier issues handover QR token
      final handoverCodeRes = await client.issueDeliveryHandoverCode(orderId, 'COURIER');
      final handoverToken = handoverCodeRes['handoverToken'] as String;
      expect(handoverToken, isNotEmpty);

      // 12. Distant customer scan (> 100m away at Bole) -> REJECTED, code not burned
      expect(
        () => client.startDeliveryHandover(
          orderId: orderId,
          token: handoverToken,
          scannedBy: 'CUSTOMER',
          lat: 9.0200,
          lng: 38.7500, // far away
        ),
        throwsException,
      );

      // 13. Near customer scan (<= 100m at Kazanchis dropoff location) -> ACCEPTED, code burned -> HANDOVER_STARTED
      final handoverRes = await client.startDeliveryHandover(
        orderId: orderId,
        token: handoverToken,
        scannedBy: 'CUSTOMER',
        lat: 8.9957,
        lng: 38.7892,
      );
      expect(handoverRes['status'], equals('HANDOVER_STARTED'));

      // 14. Invariant-7 Hardening Gate: Attempt to settle before customer visual approval MUST FAIL!
      expect(
        () => client.settleDeliveryOrder(
          orderId: orderId,
          merchantAccountId: 'merch-cbe-settle',
          courierAccountId: 'courier-cbe-settle',
          platformAccountId: 'platform-cbe-settle',
        ),
        throwsException,
      );

      // 15. Customer visually inspects goods against courier photo and approves payout -> APPROVED
      final approveRes = await client.approveDelivery(orderId, customerId);
      expect(approveRes['status'], equals('APPROVED'));

      // 16. Payout Settlement: split payout authorized and executed against balance-service reserve
      final settleRes = await client.settleDeliveryOrder(
        orderId: orderId,
        merchantAccountId: 'merch-cbe-settle',
        courierAccountId: 'courier-cbe-settle',
        platformAccountId: 'platform-cbe-settle',
      );
      expect(settleRes['status'], equals('SETTLED'));
      final splits = settleRes['splits'] as List;
      expect(splits.length, equals(3));

      // 17. Verify final customer balance: 250 ETB paid out, 0 reserved, 250 available remaining!
      final balPost = await client.fetchBalanceAccount(customerId);
      expect(balPost['total'], equals(250.0));
      expect(balPost['reserved'], equals(0.0));
      expect(balPost['available'], equals(250.0));
    });
  });
}
