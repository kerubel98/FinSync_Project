import 'dart:convert';
import 'package:http/http.dart' as http;

class ApiClient {
  final String paymentBaseUrl;
  final String merchantBaseUrl;
  final String deliveryBaseUrl;
  final String bankBaseUrl;

  ApiClient({
    this.paymentBaseUrl = 'http://localhost:3003',
    this.merchantBaseUrl = 'http://localhost:3004',
    this.deliveryBaseUrl = 'http://localhost:3006',
    this.bankBaseUrl = 'http://localhost:3002',
  });

  /// Fetch public key for offline QR verification
  Future<String> fetchPublicKey() async {
    final resp = await http.get(Uri.parse('$paymentBaseUrl/api/v1/payments/public-key'));
    if (resp.statusCode != 200) throw Exception('Failed to fetch public key: ${resp.body}');
    final data = jsonDecode(resp.body) as Map<String, dynamic>;
    return data['publicKeyPem'] as String;
  }

  /// Fetch payment details by ID
  Future<Map<String, dynamic>> fetchPayment(String paymentId) async {
    final resp = await http.get(Uri.parse('$paymentBaseUrl/api/v1/payments/$paymentId'));
    if (resp.statusCode != 200) throw Exception('Payment lookup failed: ${resp.body}');
    return jsonDecode(resp.body) as Map<String, dynamic>;
  }

  /// Execute push payment with verified QR token (INV-4)
  Future<Map<String, dynamic>> payPayment({
    required String paymentId,
    required String payerId,
    required String bankAccountId,
    required String token,
  }) async {
    final resp = await http.post(
      Uri.parse('$paymentBaseUrl/api/v1/payments/$paymentId/pay'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'payerId': payerId,
        'bankAccountId': bankAccountId,
        'token': token,
      }),
    );
    if (resp.statusCode != 200) {
      final err = jsonDecode(resp.body);
      throw Exception(err['error'] ?? 'Payment failed (${resp.statusCode})');
    }
    return jsonDecode(resp.body) as Map<String, dynamic>;
  }

  /// Create payment request (Authority of Price INV-3 & Beneficiary Lockdown INV-2)
  Future<Map<String, dynamic>> createPayment({
    required String merchantId,
    required String destinationAccountId,
    required List<Map<String, dynamic>> items,
    required String cashierId,
  }) async {
    final resp = await http.post(
      Uri.parse('$paymentBaseUrl/api/v1/payments'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'merchantId': merchantId,
        'destinationAccountId': destinationAccountId,
        'items': items,
        'createdBy': {'role': 'CASHIER', 'id': cashierId},
      }),
    );
    if (resp.statusCode != 201) {
      final err = jsonDecode(resp.body);
      throw Exception(err['error'] ?? 'Create payment failed');
    }
    return jsonDecode(resp.body) as Map<String, dynamic>;
  }

  /// Submit for approval and issue QR
  Future<Map<String, dynamic>> issuePaymentQr(String paymentId) async {
    await http.post(Uri.parse('$paymentBaseUrl/api/v1/payments/$paymentId/submit-approval'));
    final resp = await http.post(
      Uri.parse('$paymentBaseUrl/api/v1/payments/$paymentId/approve'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'role': 'MERCHANT'}),
    );
    if (resp.statusCode != 200) {
      throw Exception('Approve and issue QR failed: ${resp.body}');
    }
    return jsonDecode(resp.body) as Map<String, dynamic>;
  }

  /// Lookup item price from merchant-service (INV-3 Authority of Price)
  Future<Map<String, dynamic>> lookupItemPrice(String merchantId, String itemId) async {
    final resp = await http.get(Uri.parse('$merchantBaseUrl/api/v1/merchants/$merchantId/inventory/$itemId'));
    if (resp.statusCode != 200) throw Exception('Catalog lookup failed: ${resp.body}');
    return jsonDecode(resp.body) as Map<String, dynamic>;
  }

  /// Open a shift till session on merchant-service (INV-5)
  Future<Map<String, dynamic>> openTillSession({
    required String merchantId,
    required String cashierId,
    required String registerId,
    required double openingFloat,
  }) async {
    final resp = await http.post(
      Uri.parse('$merchantBaseUrl/api/v1/merchants/$merchantId/tills/open'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'cashierId': cashierId,
        'registerId': registerId,
        'openingFloat': openingFloat,
      }),
    );
    if (resp.statusCode != 201) {
      final err = jsonDecode(resp.body);
      throw Exception(err['error'] ?? 'Failed to open till session');
    }
    return jsonDecode(resp.body) as Map<String, dynamic>;
  }

  /// Record a till transaction (CASH_SALE, QR_SALE, CASH_DROP) on merchant-service
  Future<Map<String, dynamic>> recordTillTransaction({
    required String merchantId,
    required String sessionId,
    required String type,
    required double amount,
    String? reference,
  }) async {
    final resp = await http.post(
      Uri.parse('$merchantBaseUrl/api/v1/merchants/$merchantId/tills/$sessionId/transactions'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'type': type,
        'amount': amount,
        if (reference != null) 'reference': reference,
      }),
    );
    if (resp.statusCode != 201) {
      final err = jsonDecode(resp.body);
      throw Exception(err['error'] ?? 'Till transaction failed');
    }
    return jsonDecode(resp.body) as Map<String, dynamic>;
  }

  /// Close till session & reconcile on merchant-service (INV-5)
  Future<Map<String, dynamic>> closeTillSession({
    required String merchantId,
    required String sessionId,
    required double countedCash,
  }) async {
    final resp = await http.post(
      Uri.parse('$merchantBaseUrl/api/v1/merchants/$merchantId/tills/close'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'sessionId': sessionId,
        'countedCash': countedCash,
      }),
    );
    if (resp.statusCode != 200) {
      final err = jsonDecode(resp.body);
      throw Exception(err['error'] ?? 'Failed to close till session');
    }
    return jsonDecode(resp.body) as Map<String, dynamic>;
  }

  /// Scan delivery handover code with GPS coordinates on delivery-service (INV-7)
  Future<Map<String, dynamic>> scanDeliveryHandover({
    required String orderId,
    required String token,
    required String payerId,
    required double lat,
    required double lon,
  }) async {
    final resp = await http.post(
      Uri.parse('$deliveryBaseUrl/api/v1/deliveries/$orderId/scan'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'token': token,
        'payerId': payerId,
        'gps': {'lat': lat, 'lng': lon},
      }),
    );
    if (resp.statusCode != 200) {
      final err = jsonDecode(resp.body);
      throw Exception(err['error'] ?? 'Delivery scan failed');
    }
    return jsonDecode(resp.body) as Map<String, dynamic>;
  }

  /// Check system health across ports
  Future<Map<String, bool>> checkSystemHealth() async {
    final services = {
      'user-service (3001)': 'http://localhost:3001/health',
      'bank-gateway (3002)': 'http://localhost:3002/health',
      'payment-service (3003)': '$paymentBaseUrl/health',
      'merchant-service (3004)': '$merchantBaseUrl/health',
      'ledger-service (3005)': 'http://localhost:3005/health',
      'delivery-service (3006)': '$deliveryBaseUrl/health',
      'tax-gateway (3007)': 'http://localhost:3007/health',
    };

    final result = <String, bool>{};
    for (final entry in services.entries) {
      try {
        final resp = await http.get(Uri.parse(entry.value)).timeout(const Duration(seconds: 2));
        result[entry.key] = resp.statusCode == 200;
      } catch (_) {
        result[entry.key] = false;
      }
    }
    return result;
  }
}
