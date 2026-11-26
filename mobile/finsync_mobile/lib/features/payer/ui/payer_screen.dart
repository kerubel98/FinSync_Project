import 'package:flutter/material.dart';
import 'package:finsync_mobile/core/crypto/asymmetric_qr_verifier.dart';
import 'package:finsync_mobile/core/crypto/token_payload.dart';
import 'package:finsync_mobile/core/network/api_client.dart';
import 'package:finsync_mobile/core/theme/finsync_theme.dart';

class PayerScreen extends StatefulWidget {
  final ApiClient apiClient;
  final AsymmetricQRVerifier? verifier;

  const PayerScreen({
    super.key,
    required this.apiClient,
    this.verifier,
  });

  @override
  State<PayerScreen> createState() => _PayerScreenState();
}

class _PayerScreenState extends State<PayerScreen> {
  final TextEditingController _tokenController = TextEditingController();
  VerificationResult? _verificationResult;
  Map<String, dynamic>? _paymentDetails;
  bool _isLoading = false;
  String? _statusMessage;
  bool _isSuccess = false;

  final String _payerId = 'user-payer-1';
  final String _bankAccountId = 'cbe-payer-acc-01';

  void _verifyToken() {
    final token = _tokenController.text.trim();
    if (token.isEmpty) return;

    if (widget.verifier == null) {
      setState(() {
        _statusMessage = 'Public key not loaded yet. Checking backend...';
      });
      return;
    }

    final res = widget.verifier!.verifyToken(token);
    setState(() {
      _verificationResult = res;
      _paymentDetails = null;
      _statusMessage = null;
    });

    if (res.isValid && res.payload != null) {
      _loadPaymentDetails(res.payload!.ref);
    }
  }

  Future<void> _loadPaymentDetails(String paymentId) async {
    setState(() => _isLoading = true);
    try {
      final data = await widget.apiClient.fetchPayment(paymentId);
      setState(() {
        _paymentDetails = data;
        _isLoading = false;
      });
    } catch (e) {
      setState(() {
        _statusMessage = 'Could not fetch order lines: $e';
        _isLoading = false;
      });
    }
  }

  Future<void> _submitPayment() async {
    if (_verificationResult?.payload == null) return;
    final token = _tokenController.text.trim();
    final paymentId = _verificationResult!.payload!.ref;

    setState(() => _isLoading = true);
    try {
      final res = await widget.apiClient.payPayment(
        paymentId: paymentId,
        payerId: _payerId,
        bankAccountId: _bankAccountId,
        token: token,
      );
      setState(() {
        _isLoading = false;
        _isSuccess = true;
        _statusMessage = 'Payment successful! Status: ${res['status']}';
      });
    } catch (e) {
      setState(() {
        _isLoading = false;
        _isSuccess = false;
        _statusMessage = 'Payment rejected: $e';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final payload = _verificationResult?.payload;

    return SingleChildScrollView(
      padding: const EdgeInsets.all(16.0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16.0),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Payer QR Scanner (Offline NIST P-256 Verifier)',
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: FinSyncTheme.accentCyan),
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    'Paste or scan merchant QR code. Verification runs offline using local ECDSA secp256r1 public key cache.',
                    style: TextStyle(fontSize: 12, color: FinSyncTheme.textMuted),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _tokenController,
                    maxLines: 2,
                    decoration: InputDecoration(
                      hintText: 'eyJrIjoiUEFZTUVOVCIs...',
                      filled: true,
                      fillColor: Colors.black26,
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(8)),
                    ),
                  ),
                  const SizedBox(height: 12),
                  ElevatedButton.icon(
                    onPressed: _verifyToken,
                    icon: const Icon(Icons.qr_code_scanner),
                    label: const Text('Verify QR Token Offline'),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          if (_verificationResult != null) ...[
            _buildVerificationBadge(_verificationResult!),
            const SizedBox(height: 16),
          ],
          if (_paymentDetails != null) ...[
            _buildOrderCard(_paymentDetails!),
            const SizedBox(height: 16),
            ElevatedButton(
              onPressed: _isLoading || _isSuccess ? null : _submitPayment,
              style: ElevatedButton.styleFrom(
                backgroundColor: FinSyncTheme.successGreen,
                padding: const EdgeInsets.symmetric(vertical: 16),
              ),
              child: _isLoading
                  ? const CircularProgressIndicator(color: Colors.white)
                  : Text('Confirm & Pay (${_paymentDetails!['total']} ETB via EthSwitch)'),
            ),
          ],
          if (_statusMessage != null) ...[
            const SizedBox(height: 16),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: _isSuccess ? Colors.green.withOpacity(0.2) : Colors.red.withOpacity(0.2),
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: _isSuccess ? Colors.green : Colors.red),
              ),
              child: Text(
                _statusMessage!,
                style: TextStyle(color: _isSuccess ? Colors.greenAccent : Colors.redAccent),
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildVerificationBadge(VerificationResult res) {
    final isValid = res.isValid;
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: isValid ? Colors.green.withOpacity(0.15) : Colors.red.withOpacity(0.15),
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: isValid ? FinSyncTheme.successGreen : FinSyncTheme.errorRed),
      ),
      child: Row(
        children: [
          Icon(
            isValid ? Icons.verified_user : Icons.gpp_bad,
            color: isValid ? FinSyncTheme.successGreen : FinSyncTheme.errorRed,
            size: 32,
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  isValid ? 'Authentic Merchant Token (NIST P-256 Valid)' : 'Invalid Token Signature',
                  style: TextStyle(
                    fontWeight: FontWeight.bold,
                    color: isValid ? FinSyncTheme.successGreen : FinSyncTheme.errorRed,
                  ),
                ),
                Text(
                  isValid
                      ? 'Merchant ID: ${res.payload?.merchantId.substring(0, 8)}... | Single-use Nonce Verified'
                      : (res.error ?? 'Verification failed'),
                  style: const TextStyle(fontSize: 12, color: FinSyncTheme.textMuted),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildOrderCard(Map<String, dynamic> data) {
    final lines = (data['lines'] as List?) ?? [];
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                const Text('Order Items (Authority of Price INV-3)', style: TextStyle(fontWeight: FontWeight.bold)),
                Text('${data['total']} ETB', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: FinSyncTheme.primary)),
              ],
            ),
            const Divider(color: FinSyncTheme.cardBorder, height: 24),
            ...lines.map((l) => Padding(
                  padding: const EdgeInsets.symmetric(vertical: 4.0),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text('${l['qty']}x ${l['name']}'),
                      Text('${l['unitPrice'] * l['qty']} ETB'),
                    ],
                  ),
                )),
            const Divider(color: FinSyncTheme.cardBorder, height: 24),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                const Text('Debiting Payer Account:'),
                Text(_bankAccountId, style: const TextStyle(color: FinSyncTheme.accentCyan, fontWeight: FontWeight.bold)),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
