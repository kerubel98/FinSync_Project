import 'package:flutter/material.dart';
import 'package:finsync_mobile/core/network/api_client.dart';
import 'package:finsync_mobile/core/theme/finsync_theme.dart';

class CashierScreen extends StatefulWidget {
  final ApiClient apiClient;

  const CashierScreen({super.key, required this.apiClient});

  @override
  State<CashierScreen> createState() => _CashierScreenState();
}

class _CashierScreenState extends State<CashierScreen> {
  bool _isTillOpen = false;
  String? _sessionId;
  final double _openingFloat = 500.0;
  double _expectedCash = 500.0;
  double _totalQrSales = 0.0;

  final String _merchantId = '45772258-0e41-48d9-b99f-99414d176ca2';
  final String _destinationAccountId = 'acc-1795454948216';
  final String _cashierId = 'cashier-solomon';
  final String _registerId = 'REG-01';

  // Available items in merchant inventory
  final List<Map<String, dynamic>> _catalog = [
    {'id': 'item-coffee-special', 'name': 'Special Roast Coffee', 'price': 220.0},
    {'id': 'item-espresso', 'name': 'Single Espresso', 'price': 90.0},
  ];

  final Map<String, int> _cart = {};
  String? _generatedQrToken;
  String? _statusMessage;
  bool _isLoading = false;

  Future<void> _openTill() async {
    setState(() => _isLoading = true);
    try {
      final session = await widget.apiClient.openTillSession(
        merchantId: _merchantId,
        cashierId: _cashierId,
        registerId: _registerId,
        openingFloat: _openingFloat,
      );
      setState(() {
        _isTillOpen = true;
        _sessionId = session['sessionId'] as String?;
        _expectedCash = (session['expectedCash'] as num?)?.toDouble() ?? _openingFloat;
        _totalQrSales = 0.0;
        _isLoading = false;
        _statusMessage = 'Till session $_sessionId opened on merchant-service with float: ${_openingFloat.toStringAsFixed(2)} ETB';
      });
    } catch (e) {
      setState(() {
        _isLoading = false;
        _statusMessage = 'Failed to open till on backend: $e';
      });
    }
  }

  Future<void> _recordCashDrop(double amount) async {
    if (amount <= 0 || amount > _expectedCash || _sessionId == null) return;
    setState(() => _isLoading = true);
    try {
      final res = await widget.apiClient.recordTillTransaction(
        merchantId: _merchantId,
        sessionId: _sessionId!,
        type: 'CASH_DROP',
        amount: amount,
        reference: 'Safe drop from Flutter POS',
      );
      final session = res['session'] as Map<String, dynamic>?;
      setState(() {
        _expectedCash = (session?['expectedCash'] as num?)?.toDouble() ?? (_expectedCash - amount);
        _isLoading = false;
        _statusMessage = 'Recorded cash drop of ${amount.toStringAsFixed(2)} ETB on merchant-service';
      });
    } catch (e) {
      setState(() {
        _isLoading = false;
        _statusMessage = 'Cash drop failed: $e';
      });
    }
  }

  Future<void> _closeTill(double countedCash) async {
    if (_sessionId == null) return;
    setState(() => _isLoading = true);
    try {
      final report = await widget.apiClient.closeTillSession(
        merchantId: _merchantId,
        sessionId: _sessionId!,
        countedCash: countedCash,
      );
      setState(() {
        _isTillOpen = false;
        _sessionId = null;
        _isLoading = false;
        _statusMessage = 'Till closed (${report['status']})! Variance: ${report['variance']} ETB';
      });
    } catch (e) {
      setState(() {
        _isLoading = false;
        _statusMessage = 'Till close failed: $e';
      });
    }
  }

  Future<void> _createQrSale() async {
    if (_cart.isEmpty) return;
    setState(() => _isLoading = true);

    final items = _cart.entries
        .where((e) => e.value > 0)
        .map((e) => {'itemId': e.key, 'qty': e.value})
        .toList();

    try {
      final pr = await widget.apiClient.createPayment(
        merchantId: _merchantId,
        destinationAccountId: _destinationAccountId,
        items: items,
        cashierId: _cashierId,
      );
      final paymentId = pr['paymentId'] as String;

      final approved = await widget.apiClient.issuePaymentQr(paymentId);
      final qrData = approved['qr'] as Map<String, dynamic>?;
      final token = qrData?['token'] as String?;

      final saleTotal = (pr['total'] as num).toDouble();
      setState(() {
        _generatedQrToken = token;
        _totalQrSales += saleTotal;
        _cart.clear();
        _isLoading = false;
        _statusMessage = 'Asymmetric QR generated for ${saleTotal.toStringAsFixed(2)} ETB!';
      });
    } catch (e) {
      setState(() {
        _isLoading = false;
        _statusMessage = 'QR Generation failed: $e';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16.0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _buildTillStatusBar(),
          const SizedBox(height: 16),
          if (!_isTillOpen)
            _buildOpenTillCard()
          else ...[
            _buildCatalogCard(),
            const SizedBox(height: 16),
            if (_generatedQrToken != null) _buildQrTokenDisplay(),
            const SizedBox(height: 16),
            _buildTillManagementCard(),
          ],
          if (_statusMessage != null) ...[
            const SizedBox(height: 16),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: FinSyncTheme.cardBackground,
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: FinSyncTheme.primary),
              ),
              child: Text(_statusMessage!, style: const TextStyle(color: FinSyncTheme.textLight)),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildTillStatusBar() {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  _isTillOpen ? 'TILL SESSION: ACTIVE' : 'TILL SESSION: CLOSED',
                  style: TextStyle(
                    fontWeight: FontWeight.bold,
                    color: _isTillOpen ? FinSyncTheme.successGreen : FinSyncTheme.errorRed,
                  ),
                ),
                Text('Cashier: $_cashierId | Merchant: ${_merchantId.substring(0, 8)}...',
                    style: const TextStyle(fontSize: 12, color: FinSyncTheme.textMuted)),
              ],
            ),
            if (_isTillOpen)
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  const Text('Expected Cash in Till:', style: TextStyle(fontSize: 10, color: FinSyncTheme.textMuted)),
                  Text('${_expectedCash.toStringAsFixed(2)} ETB',
                      style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: FinSyncTheme.accentCyan)),
                ],
              ),
          ],
        ),
      ),
    );
  }

  Widget _buildOpenTillCard() {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          children: [
            const Icon(Icons.point_of_sale, size: 48, color: FinSyncTheme.primary),
            const SizedBox(height: 12),
            const Text('Open Shift Till Session (INV-5 Anti-Collusion)', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
            const SizedBox(height: 8),
            Text('Opening Float: ${_openingFloat.toStringAsFixed(2)} ETB', style: const TextStyle(color: FinSyncTheme.textMuted)),
            const SizedBox(height: 16),
            ElevatedButton(
              onPressed: _openTill,
              child: const Text('Count Float & Open Shift'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildCatalogCard() {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Merchant Catalog (Authority of Price INV-3)', style: TextStyle(fontWeight: FontWeight.bold)),
            const SizedBox(height: 8),
            ..._catalog.map((item) {
              final id = item['id'] as String;
              final qty = _cart[id] ?? 0;
              return ListTile(
                title: Text(item['name']),
                subtitle: Text('${(item['price'] as double).toStringAsFixed(2)} ETB'),
                trailing: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    IconButton(
                      icon: const Icon(Icons.remove_circle_outline),
                      onPressed: qty > 0 ? () => setState(() => _cart[id] = qty - 1) : null,
                    ),
                    Text('$qty', style: const TextStyle(fontWeight: FontWeight.bold)),
                    IconButton(
                      icon: const Icon(Icons.add_circle_outline),
                      onPressed: () => setState(() => _cart[id] = qty + 1),
                    ),
                  ],
                ),
              );
            }),
            const SizedBox(height: 12),
            ElevatedButton.icon(
              onPressed: _isLoading || _cart.values.every((q) => q == 0) ? null : _createQrSale,
              icon: const Icon(Icons.qr_code_2),
              label: const Text('Generate Asymmetric Payment QR'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildQrTokenDisplay() {
    return Card(
      color: Colors.black45,
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Row(
              children: [
                Icon(Icons.qr_code, color: FinSyncTheme.primary),
                SizedBox(width: 8),
                Text('Active Asymmetric QR Token (P-256 Signed)', style: TextStyle(fontWeight: FontWeight.bold)),
              ],
            ),
            const SizedBox(height: 8),
            SelectableText(
              _generatedQrToken!,
              style: const TextStyle(fontSize: 11, fontFamily: 'monospace', color: FinSyncTheme.accentCyan),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildTillManagementCard() {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.spaceAround,
          children: [
            OutlinedButton.icon(
              onPressed: () => _recordCashDrop(200.0),
              icon: const Icon(Icons.move_to_inbox),
              label: const Text('Drop 200 ETB to Safe'),
            ),
            ElevatedButton.icon(
              onPressed: () => _closeTill(_expectedCash),
              icon: const Icon(Icons.lock_clock),
              style: ElevatedButton.styleFrom(backgroundColor: FinSyncTheme.errorRed),
              label: const Text('Close & Reconcile Till'),
            ),
          ],
        ),
      ),
    );
  }
}
