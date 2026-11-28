import 'dart:convert';
import 'package:http/http.dart' as http;

class ApiClient {
  final String paymentBaseUrl;
  final String merchantBaseUrl;
  final String deliveryBaseUrl;
  final String bankBaseUrl;
  final String balanceBaseUrl;
  final String catalogBaseUrl;
  final String userBaseUrl;

  ApiClient({
    this.paymentBaseUrl = 'http://localhost:3003',
    this.merchantBaseUrl = 'http://localhost:3004',
    this.deliveryBaseUrl = 'http://localhost:3006',
    this.bankBaseUrl = 'http://localhost:3002',
    this.balanceBaseUrl = 'http://localhost:3008',
    this.catalogBaseUrl = 'http://localhost:3010',
    this.userBaseUrl = 'http://localhost:3001',
  });

  /// Register user identity (Step 1: SignUp.dc.html)
  Future<Map<String, dynamic>> registerUser({
    required String fullName,
    required String phone,
    required String nationalId,
  }) async {
    final resp = await http.post(
      Uri.parse('$userBaseUrl/api/v1/users/register'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'fullName': fullName,
        'phone': phone,
        'nationalId': nationalId,
      }),
    ).timeout(const Duration(seconds: 3));
    if (resp.statusCode != 201 && resp.statusCode != 200) {
      throw Exception('Registration failed: ${resp.body}');
    }
    return jsonDecode(resp.body) as Map<String, dynamic>;
  }

  /// Search marketplace catalog items (INV-3 Authority of Price)
  Future<List<dynamic>> searchCatalog({String query = '', String? category}) async {
    final uri = Uri.parse('$catalogBaseUrl/api/v1/catalog/search').replace(
      queryParameters: {
        if (query.isNotEmpty) 'q': query,
        if (category != null && category != 'All') 'category': category,
      },
    );
    final resp = await http.get(uri).timeout(const Duration(seconds: 3));
    if (resp.statusCode != 200) throw Exception('Catalog search failed: ${resp.body}');
    final decoded = jsonDecode(resp.body);
    if (decoded is List) return decoded;
    if (decoded is Map<String, dynamic> && decoded['items'] is List) {
      return decoded['items'] as List<dynamic>;
    }
    return const [];
  }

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
      'balance-service (3008)': '$balanceBaseUrl/health',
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

  /// Top-up customer bank-locked balance (v2.1 INV-1)
  Future<Map<String, dynamic>> topUpBalance({
    required String userId,
    required String bankAccountId,
    required String bankRef,
    required double amount,
  }) async {
    final resp = await http.post(
      Uri.parse('$balanceBaseUrl/api/v1/balance/topup'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'userId': userId,
        'bankAccountId': bankAccountId,
        'bankRef': bankRef,
        'amount': amount,
      }),
    );
    if (resp.statusCode != 201) {
      throw Exception('TopUp failed: ${resp.body}');
    }
    return jsonDecode(resp.body) as Map<String, dynamic>;
  }

  /// Query customer balance account (v2.1)
  Future<Map<String, dynamic>> fetchBalanceAccount(String userId) async {
    final resp = await http.get(Uri.parse('$balanceBaseUrl/api/v1/balance/accounts/$userId'));
    if (resp.statusCode != 200) {
      throw Exception('Fetch balance failed: ${resp.body}');
    }
    return jsonDecode(resp.body) as Map<String, dynamic>;
  }

  // ==========================================
  // Delivery v2.1 Endpoints
  // ==========================================

  Future<Map<String, dynamic>> requestDeliveryOrder({
    required String customerId,
    required String merchantId,
    required double itemTotal,
    required double deliveryFee,
    required double serviceFee,
    required double lat,
    required double lng,
    String? pickupArea,
    String? dropoffArea,
    String? itemName,
    bool autoReserve = true,
  }) async {
    final resp = await http.post(
      Uri.parse('$deliveryBaseUrl/api/v1/deliveries/request'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'customerId': customerId,
        'merchantId': merchantId,
        'fees': {
          'itemTotal': itemTotal,
          'deliveryFee': deliveryFee,
          'serviceFee': serviceFee,
        },
        'destination': {'lat': lat, 'lng': lng},
        'pickup': {'area': pickupArea ?? 'Bole', 'address': 'Bole Mall', 'phone': '+251911111111'},
        'dropoff': {'area': dropoffArea ?? 'Kazanchis', 'address': 'Kazanchis Apt 5B', 'phone': '+251911222222'},
        'item': {'name': itemName ?? 'Package', 'weightKg': 1.0, 'pictureRef': ''},
        'autoReserve': autoReserve,
      }),
    );
    if (resp.statusCode != 201) {
      throw Exception('Create delivery failed: ${resp.body}');
    }
    return jsonDecode(resp.body) as Map<String, dynamic>;
  }

  Future<Map<String, dynamic>> acceptDeliveryOrder(String orderId) async {
    final resp = await http.post(
      Uri.parse('$deliveryBaseUrl/api/v1/deliveries/$orderId/accept'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'by': 'MERCHANT'}),
    );
    if (resp.statusCode != 200) throw Exception('Accept delivery failed: ${resp.body}');
    return jsonDecode(resp.body) as Map<String, dynamic>;
  }

  Future<Map<String, dynamic>> assignDeliveryCourier(String orderId, String courierId) async {
    final resp = await http.post(
      Uri.parse('$deliveryBaseUrl/api/v1/deliveries/$orderId/assign'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'courierId': courierId}),
    );
    if (resp.statusCode != 200) throw Exception('Assign courier failed: ${resp.body}');
    return jsonDecode(resp.body) as Map<String, dynamic>;
  }

  Future<Map<String, dynamic>> fetchDeliveryPortalView(String orderId) async {
    final resp = await http.get(Uri.parse('$deliveryBaseUrl/api/v1/deliveries/$orderId/portal-view'));
    if (resp.statusCode != 200) throw Exception('Portal view failed: ${resp.body}');
    return jsonDecode(resp.body) as Map<String, dynamic>;
  }

  Future<Map<String, dynamic>> fetchDeliveryCourierView(String orderId, String courierId) async {
    final resp = await http.get(Uri.parse('$deliveryBaseUrl/api/v1/deliveries/$orderId/courier-view?courierId=$courierId'));
    if (resp.statusCode != 200) throw Exception('Courier view failed: ${resp.body}');
    return jsonDecode(resp.body) as Map<String, dynamic>;
  }

  Future<Map<String, dynamic>> prepareDeliveryPickup({
    required String orderId,
    required String courierId,
    required String photoRef,
    required String itemId,
  }) async {
    final resp = await http.post(
      Uri.parse('$deliveryBaseUrl/api/v1/deliveries/$orderId/pickup/prepare'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'courierId': courierId,
        'photoRef': photoRef,
        'itemId': itemId,
      }),
    );
    if (resp.statusCode != 200) throw Exception('Prepare pickup failed: ${resp.body}');
    return jsonDecode(resp.body) as Map<String, dynamic>;
  }

  Future<Map<String, dynamic>> dispatchDeliveryOrder({
    required String orderId,
    required String token,
    required String scannedByMerchantId,
  }) async {
    final resp = await http.post(
      Uri.parse('$deliveryBaseUrl/api/v1/deliveries/$orderId/dispatch'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'token': token,
        'scannedByMerchantId': scannedByMerchantId,
      }),
    );
    if (resp.statusCode != 200) throw Exception('Dispatch failed: ${resp.body}');
    return jsonDecode(resp.body) as Map<String, dynamic>;
  }

  Future<Map<String, dynamic>> startDeliveryTransit(String orderId, String courierId) async {
    final resp = await http.post(
      Uri.parse('$deliveryBaseUrl/api/v1/deliveries/$orderId/transit/start'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'by': courierId}),
    );
    if (resp.statusCode != 200) throw Exception('Start transit failed: ${resp.body}');
    return jsonDecode(resp.body) as Map<String, dynamic>;
  }

  Future<Map<String, dynamic>> issueDeliveryHandoverCode(String orderId, String by) async {
    final resp = await http.post(
      Uri.parse('$deliveryBaseUrl/api/v1/deliveries/$orderId/handover/code'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'by': by}),
    );
    if (resp.statusCode != 200) throw Exception('Issue handover code failed: ${resp.body}');
    return jsonDecode(resp.body) as Map<String, dynamic>;
  }

  Future<Map<String, dynamic>> startDeliveryHandover({
    required String orderId,
    required String token,
    required String scannedBy,
    required double lat,
    required double lng,
  }) async {
    final resp = await http.post(
      Uri.parse('$deliveryBaseUrl/api/v1/deliveries/$orderId/handover/start'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'token': token,
        'scannedBy': scannedBy,
        'gps': {'lat': lat, 'lng': lng},
      }),
    );
    if (resp.statusCode != 200) throw Exception('Start handover failed: ${resp.body}');
    return jsonDecode(resp.body) as Map<String, dynamic>;
  }

  Future<Map<String, dynamic>> approveDelivery(String orderId, String byCustomerId) async {
    final resp = await http.post(
      Uri.parse('$deliveryBaseUrl/api/v1/deliveries/$orderId/approve'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'by': byCustomerId}),
    );
    if (resp.statusCode != 200) throw Exception('Approve delivery failed: ${resp.body}');
    return jsonDecode(resp.body) as Map<String, dynamic>;
  }

  Future<Map<String, dynamic>> settleDeliveryOrder({
    required String orderId,
    required String merchantAccountId,
    required String courierAccountId,
    required String platformAccountId,
  }) async {
    final resp = await http.post(
      Uri.parse('$deliveryBaseUrl/api/v1/deliveries/$orderId/settle'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'merchantAccountId': merchantAccountId,
        'courierAccountId': courierAccountId,
        'platformAccountId': platformAccountId,
      }),
    );
    if (resp.statusCode != 200) throw Exception('Settle delivery failed: ${resp.body}');
    return jsonDecode(resp.body) as Map<String, dynamic>;
  }
}
