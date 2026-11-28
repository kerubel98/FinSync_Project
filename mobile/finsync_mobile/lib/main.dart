import 'dart:ui';
import 'package:flutter/material.dart';
import 'core/crypto/asymmetric_qr_verifier.dart';
import 'core/network/api_client.dart';
import 'core/theme/finsync_theme.dart';
import 'core/theme/liquid_glass.dart';
import 'features/cashier/ui/cashier_screen.dart';
import 'features/courier/ui/courier_screen.dart';
import 'features/payer/ui/payer_screen.dart';

void main() {
  runApp(const FinSyncApp());
}

class FinSyncApp extends StatelessWidget {
  const FinSyncApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'FinSync',
      debugShowCheckedModeBanner: false,
      theme: FinSyncTheme.themeData,
      home: const MainNavigationScreen(),
    );
  }
}

class MainNavigationScreen extends StatefulWidget {
  const MainNavigationScreen({super.key});

  @override
  State<MainNavigationScreen> createState() => _MainNavigationScreenState();
}

class _MainNavigationScreenState extends State<MainNavigationScreen> {
  final ApiClient _apiClient = ApiClient();
  AsymmetricQRVerifier? _verifier;
  int _selectedIndex = 0;
  String _keySyncStatus = 'Public key not synced';

  Future<void> _syncPublicKey() async {
    try {
      final pem = await _apiClient.fetchPublicKey();
      setState(() {
        _verifier = AsymmetricQRVerifier.fromPem(pem);
        _keySyncStatus = 'NIST P-256 public key cached for offline verification';
      });
    } catch (e) {
      setState(() {
        _keySyncStatus = 'Failed to sync public key: $e';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final pages = [
      PayerScreen(apiClient: _apiClient, verifier: _verifier),
      CashierScreen(apiClient: _apiClient),
      CourierScreen(apiClient: _apiClient),
      _RailsStatusView(
        keySyncStatus: _keySyncStatus,
        isSynced: _verifier != null,
        onSyncKey: _syncPublicKey,
      ),
    ];

    return EthSwitchBackground(
      child: Scaffold(
        backgroundColor: Colors.transparent,
        appBar: AppBar(
          backgroundColor: Colors.transparent,
          title: const Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text('FinSync'),
              Text(
                'on EthSwitch',
                style: TextStyle(
                  fontSize: 12,
                  color: FinSyncTheme.accentCyan,
                  fontWeight: FontWeight.normal,
                ),
              ),
            ],
          ),
        ),
        body: pages[_selectedIndex],
        bottomNavigationBar: ClipRRect(
          child: BackdropFilter(
            filter: ImageFilter.blur(sigmaX: 28, sigmaY: 28),
            child: Container(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [
                    Colors.white.withValues(alpha: 0.14),
                    Colors.white.withValues(alpha: 0.06),
                  ],
                ),
                border: Border(
                  top: BorderSide(color: Colors.white.withValues(alpha: 0.24)),
                ),
              ),
              child: BottomNavigationBar(
                currentIndex: _selectedIndex,
                type: BottomNavigationBarType.fixed,
                backgroundColor: Colors.transparent,
                elevation: 0,
                selectedItemColor: FinSyncTheme.primary,
                unselectedItemColor: FinSyncTheme.textMuted,
                onTap: (index) => setState(() => _selectedIndex = index),
                items: const [
                  BottomNavigationBarItem(icon: Icon(Icons.qr_code_scanner), label: 'Payer'),
                  BottomNavigationBarItem(icon: Icon(Icons.point_of_sale), label: 'Cashier Till'),
                  BottomNavigationBarItem(icon: Icon(Icons.local_shipping), label: 'Courier'),
                  BottomNavigationBarItem(icon: Icon(Icons.account_balance), label: 'Rails'),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _RailsStatusView extends StatelessWidget {
  final String keySyncStatus;
  final bool isSynced;
  final VoidCallback onSyncKey;

  const _RailsStatusView({
    required this.keySyncStatus,
    required this.isSynced,
    required this.onSyncKey,
  });

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
      children: [
        LiquidGlassCard(
          selected: isSynced,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text(
                    'EthSwitch National Rails',
                    style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                  ),
                  LiquidGlassChip(
                    label: isSynced ? 'P-256 Cached' : 'Offline Key Pending',
                    color: isSynced ? FinSyncTheme.successGreen : const Color(0xFFFF9B5E),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Text(
                keySyncStatus,
                style: const TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
              ),
              const SizedBox(height: 16),
              LiquidGlassButton(
                label: 'Sync ECDSA Public Key',
                icon: Icons.key_outlined,
                onPressed: onSyncKey,
              ),
            ],
          ),
        ),
      ],
    );
  }
}
