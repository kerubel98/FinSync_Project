import 'package:flutter/material.dart';
import 'core/crypto/asymmetric_qr_verifier.dart';
import 'core/network/api_client.dart';
import 'core/theme/finsync_theme.dart';
import 'core/theme/liquid_glass.dart';
import 'features/cashier/ui/cashier_screen.dart';
import 'features/courier/ui/courier_screen.dart';
import 'features/merchant/ui/merchant_screen.dart';
import 'features/onboarding/ui/onboarding_flow.dart';
import 'features/payer/ui/payer_screen.dart';

void main() {
  runApp(const FinSyncApp());
}

enum FinSyncRole { payer, merchant, cashier, courier }

class FinSyncApp extends StatelessWidget {
  const FinSyncApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'FinSync',
      debugShowCheckedModeBanner: false,
      theme: FinSyncTheme.themeData,
      home: const FinSyncRootShell(),
    );
  }
}

class FinSyncRootShell extends StatefulWidget {
  const FinSyncRootShell({super.key});

  @override
  State<FinSyncRootShell> createState() => _FinSyncRootShellState();
}

class _FinSyncRootShellState extends State<FinSyncRootShell> {
  final ApiClient _apiClient = ApiClient();
  AsymmetricQRVerifier? _verifier;

  bool _onboarded = false;
  FinSyncRole _role = FinSyncRole.payer;
  String _userId = '';
  String _bankName = '';
  String _bankAccountId = '';

  Future<void> _syncPublicKeySilently() async {
    try {
      final pem = await _apiClient.fetchPublicKey();
      if (!mounted) return;
      setState(() => _verifier = AsymmetricQRVerifier.fromPem(pem));
    } catch (_) {
      // Offline/unreachable until backend is running
    }
  }

  Widget _buildRoleSwitcher() {
    final label = switch (_role) {
      FinSyncRole.payer => 'Payer',
      FinSyncRole.merchant => 'Merchant',
      FinSyncRole.cashier => 'Cashier',
      FinSyncRole.courier => 'Courier',
    };
    return PopupMenuButton<FinSyncRole>(
      color: const Color(0xFF171E3D),
      onSelected: (r) => setState(() => _role = r),
      itemBuilder: (_) => const [
        PopupMenuItem(value: FinSyncRole.payer, child: Text('Payer')),
        PopupMenuItem(value: FinSyncRole.merchant, child: Text('Merchant')),
        PopupMenuItem(value: FinSyncRole.cashier, child: Text('Cashier')),
        PopupMenuItem(value: FinSyncRole.courier, child: Text('Courier')),
      ],
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
        decoration: BoxDecoration(
          color: Colors.white.withValues(alpha: 0.12),
          borderRadius: BorderRadius.circular(999),
          border: Border.all(color: Colors.white.withValues(alpha: 0.25)),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(label, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
            const SizedBox(width: 4),
            const Icon(Icons.expand_more, size: 16),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    Widget body;
    if (!_onboarded) {
      body = OnboardingFlow(
        apiClient: _apiClient,
        onCompleted: ({
          required String userId,
          required String fullName,
          required String bankName,
          required String bankAccountId,
        }) {
          setState(() {
            _userId = userId;
            _bankName = bankName;
            _bankAccountId = bankAccountId;
            _onboarded = true;
          });
          _syncPublicKeySilently();
        },
      );
    } else {
      final switcher = _buildRoleSwitcher();
      body = switch (_role) {
        FinSyncRole.payer => PayerShell(
            apiClient: _apiClient,
            verifier: _verifier,
            userId: _userId,
            bankName: _bankName,
            bankAccountId: _bankAccountId,
            roleSwitcher: switcher,
          ),
        FinSyncRole.merchant => MerchantShell(apiClient: _apiClient, roleSwitcher: switcher),
        FinSyncRole.cashier => CashierScreen(apiClient: _apiClient, roleSwitcher: switcher),
        FinSyncRole.courier => CourierScreen(apiClient: _apiClient, roleSwitcher: switcher),
      };
    }

    return EthSwitchBackground(
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 430),
          child: body,
        ),
      ),
    );
  }
}
