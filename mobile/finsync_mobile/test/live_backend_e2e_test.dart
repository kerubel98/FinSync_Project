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

    test('All 7 Java Spring Boot microservice health endpoints are UP in Docker', () async {
      final ports = [3001, 3002, 3003, 3004, 3005, 3006, 3007];

      for (final port in ports) {
        final resp = await http.get(Uri.parse('http://localhost:$port/health'));
        expect(resp.statusCode, equals(200), reason: 'Port $port failed with status ${resp.statusCode}');
        final body = jsonDecode(resp.body) as Map<String, dynamic>;
        expect(body['status'], equals('UP'), reason: 'Port $port reported unhealthy');
      }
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
      expect(orderData['status'], equals('FUNDS_LOCKED'));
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
  });
}
