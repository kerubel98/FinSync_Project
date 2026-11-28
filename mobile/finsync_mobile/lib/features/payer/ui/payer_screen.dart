import 'package:flutter/material.dart';
import '../../../core/crypto/asymmetric_qr_verifier.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/finsync_theme.dart';
import '../../../core/theme/liquid_glass.dart';

/// Payer Home & QR Checkout (aligned with Home.dc.html & Main.dc.html).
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
  final _tokenController = TextEditingController();
  final _payerIdController = TextEditingController();
  final _bankAccountController = TextEditingController();

  String _statusMessage = 'Scan or paste a signed EthSwitch QR token to verify offline.';
  bool _isBusy = false;
  bool? _lastValid;
  int _selectedSourceIndex = 0; // 0 = Bank-Locked Reserve, 1 = Direct Bank Pull

  @override
  void dispose() {
    _tokenController.dispose();
    _payerIdController.dispose();
    _bankAccountController.dispose();
    super.dispose();
  }

  void _verifyOffline() {
    final verifier = widget.verifier;
    if (verifier == null) {
      setState(() {
        _lastValid = false;
        _statusMessage = 'Public key not cached yet. Sync ECDSA key in Rails tab first.';
      });
      return;
    }

    final result = verifier.verifyToken(_tokenController.text.trim());
    setState(() {
      _lastValid = result.isValid;
      if (result.isValid && result.payload != null) {
        _statusMessage =
            'Verified offline (NIST P-256): ${result.payload!.kind} ref ${result.payload!.ref} (Merchant ${result.payload!.merchantId})';
      } else {
        _statusMessage = 'Verification failed: ${result.error}';
      }
    });
  }

  Future<void> _submitPayment() async {
    final verifier = widget.verifier;
    if (verifier == null) {
      setState(() {
        _lastValid = false;
        _statusMessage = 'Cannot pay without cached public key verification.';
      });
      return;
    }

    final token = _tokenController.text.trim();
    final verification = verifier.verifyToken(token);
    if (!verification.isValid || verification.payload == null) {
      setState(() {
        _lastValid = false;
        _statusMessage = 'Blocked: ${verification.error ?? 'Invalid QR token'}';
      });
      return;
    }

    setState(() => _isBusy = true);
    try {
      final res = await widget.apiClient.payPayment(
        paymentId: verification.payload!.ref,
        payerId: _payerIdController.text.trim(),
        bankAccountId: _bankAccountController.text.trim(),
        token: token,
      );
      setState(() {
        _lastValid = true;
        _statusMessage = 'Payment settled via EthSwitch: ${res['status'] ?? 'SUCCESS'}';
      });
    } catch (e) {
      setState(() {
        _lastValid = false;
        _statusMessage = 'Payment error: $e';
      });
    } finally {
      if (mounted) setState(() => _isBusy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
      children: [
        // Hero Bank-Locked Custody Card (Home.dc.html)
        LiquidGlassCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text(
                    'Bank-Locked Custody',
                    style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
                  ),
                  LiquidGlassChip.ok('INV-1 National Custody'),
                ],
              ),
              const SizedBox(height: 8),
              const Text(
                'EthSwitch Wallet',
                style: TextStyle(fontSize: 24, fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 4),
              const Text(
                'Funds remain held at your commercial bank until verified QR or escrow release.',
                style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),

        // Funding Source Selector (Main.dc.html)
        const Padding(
          padding: EdgeInsets.only(left: 4, bottom: 8),
          child: Text('Pay from', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700)),
        ),
        LiquidGlassCard(
          selected: _selectedSourceIndex == 0,
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          onTap: () => setState(() => _selectedSourceIndex = 0),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Bank-Locked Reserve', style: TextStyle(fontWeight: FontWeight.w700)),
                  Text('BalanceReserve (:3008)', style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 12)),
                ],
              ),
              Text(
                _selectedSourceIndex == 0 ? 'Selected' : 'Choose',
                style: TextStyle(
                  color: _selectedSourceIndex == 0 ? FinSyncTheme.primary : FinSyncTheme.textMuted,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 10),
        LiquidGlassCard(
          selected: _selectedSourceIndex == 1,
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          onTap: () => setState(() => _selectedSourceIndex = 1),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Direct Bank Account', style: TextStyle(fontWeight: FontWeight.w700)),
                  Text('EthSwitch IPS / NPG Pull', style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 12)),
                ],
              ),
              Text(
                _selectedSourceIndex == 1 ? 'Selected' : 'Choose',
                style: TextStyle(
                  color: _selectedSourceIndex == 1 ? FinSyncTheme.primary : FinSyncTheme.textMuted,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),

        // Offline NIST P-256 QR Checkout Card
        LiquidGlassCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text(
                    'Payer QR Checkout',
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                  ),
                  LiquidGlassChip(
                    label: widget.verifier != null ? 'Key Cached' : 'Key Unsynced',
                    color: widget.verifier != null ? FinSyncTheme.accentCyan : const Color(0xFFFF9B5E),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _tokenController,
                decoration: const InputDecoration(
                  labelText: 'Signed QR Token (payload.signature)',
                ),
                maxLines: 2,
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _payerIdController,
                decoration: const InputDecoration(labelText: 'Payer ID'),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _bankAccountController,
                decoration: const InputDecoration(labelText: 'Bank Account ID'),
              ),
              const SizedBox(height: 16),
              Row(
                children: [
                  Expanded(
                    child: LiquidGlassButton(
                      label: 'Verify Offline',
                      secondary: true,
                      icon: Icons.verified_user_outlined,
                      onPressed: _isBusy ? null : _verifyOffline,
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: LiquidGlassButton(
                      label: 'Pay Now',
                      icon: Icons.lock_outline,
                      onPressed: _isBusy ? null : _submitPayment,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              Text(
                _statusMessage,
                style: TextStyle(
                  fontSize: 13,
                  color: _lastValid == null
                      ? FinSyncTheme.textMuted
                      : (_lastValid! ? FinSyncTheme.successGreen : FinSyncTheme.errorRed),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
