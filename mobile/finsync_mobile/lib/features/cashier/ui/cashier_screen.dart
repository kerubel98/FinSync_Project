import 'package:flutter/material.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/finsync_theme.dart';
import '../../../core/theme/liquid_glass.dart';

/// Cashier Till & Single-Use QR Issuance (aligned with Cashier.dc.html).
class CashierScreen extends StatefulWidget {
  final ApiClient apiClient;

  const CashierScreen({super.key, required this.apiClient});

  @override
  State<CashierScreen> createState() => _CashierScreenState();
}

class _CashierScreenState extends State<CashierScreen> {
  final _merchantIdController = TextEditingController();
  final _destinationAccountController = TextEditingController();
  final _cashierIdController = TextEditingController();
  final _itemIdController = TextEditingController();
  final _quantityController = TextEditingController(text: '1');

  String _status = 'Enter item ID and quantity. Prices resolve strictly from inventory (INV-3).';
  String? _issuedQrToken;
  bool _isBusy = false;

  @override
  void dispose() {
    _merchantIdController.dispose();
    _destinationAccountController.dispose();
    _cashierIdController.dispose();
    _itemIdController.dispose();
    _quantityController.dispose();
    super.dispose();
  }

  Future<void> _createAndIssueQr() async {
    final quantity = int.tryParse(_quantityController.text.trim()) ?? 0;
    if (quantity <= 0) {
      setState(() => _status = 'Quantity must be a positive integer.');
      return;
    }

    setState(() => _isBusy = true);
    try {
      final created = await widget.apiClient.createPayment(
        merchantId: _merchantIdController.text.trim(),
        destinationAccountId: _destinationAccountController.text.trim(),
        items: [
          {'itemId': _itemIdController.text.trim(), 'quantity': quantity},
        ],
        cashierId: _cashierIdController.text.trim(),
      );
      final paymentId = created['id'] as String? ?? created['paymentId'] as String;
      final issued = await widget.apiClient.issuePaymentQr(paymentId);
      final token = issued['qrToken'] as String? ?? issued['token'] as String? ?? 'READY';
      setState(() {
        _issuedQrToken = token;
        _status = 'Single-use NIST P-256 QR issued for $paymentId.';
      });
    } catch (e) {
      setState(() => _status = 'Till error: $e');
    } finally {
      if (mounted) setState(() => _isBusy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
      children: [
        LiquidGlassCard(
          selected: true,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text(
                    'Cashier Till',
                    style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                  ),
                  LiquidGlassChip.warn('INV-2 · INV-3 · INV-5'),
                ],
              ),
              const SizedBox(height: 6),
              const Text(
                'Amount and destination account are locked by merchant policy. Cashiers cannot modify prices.',
                style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 12),
              ),
              const SizedBox(height: 14),
              TextField(
                controller: _merchantIdController,
                decoration: const InputDecoration(labelText: 'Merchant ID'),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _destinationAccountController,
                decoration: const InputDecoration(labelText: 'Authorized Merchant Account ID'),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _cashierIdController,
                decoration: const InputDecoration(labelText: 'Cashier ID'),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    flex: 2,
                    child: TextField(
                      controller: _itemIdController,
                      decoration: const InputDecoration(labelText: 'Item ID'),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: TextField(
                      controller: _quantityController,
                      keyboardType: TextInputType.number,
                      decoration: const InputDecoration(labelText: 'Qty'),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              LiquidGlassButton(
                label: 'Create Payment & Issue QR',
                icon: Icons.qr_code_2,
                onPressed: _isBusy ? null : _createAndIssueQr,
              ),
              const SizedBox(height: 12),
              Text(
                _status,
                style: const TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
              ),
            ],
          ),
        ),
        if (_issuedQrToken != null) ...[
          const SizedBox(height: 14),
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(24),
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withValues(alpha: 0.25),
                  blurRadius: 24,
                  offset: const Offset(0, 10),
                ),
              ],
            ),
            child: Column(
              children: [
                const Icon(Icons.qr_code_2, size: 96, color: Color(0xFF14201A)),
                const SizedBox(height: 8),
                const Text(
                  'Show to the customer',
                  style: TextStyle(
                    color: Color(0xFF14201A),
                    fontWeight: FontWeight.w700,
                    fontSize: 15,
                  ),
                ),
                const SizedBox(height: 4),
                SelectableText(
                  _issuedQrToken!,
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: Color(0xFF46544C), fontSize: 11),
                ),
              ],
            ),
          ),
        ],
      ],
    );
  }
}
