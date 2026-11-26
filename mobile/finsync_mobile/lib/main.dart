import 'package:flutter/material.dart';
import 'core/crypto/asymmetric_qr_verifier.dart';
import 'core/network/api_client.dart';
import 'core/theme/finsync_theme.dart';
import 'features/payer/ui/payer_screen.dart';
import 'features/cashier/ui/cashier_screen.dart';
import 'features/courier/ui/courier_screen.dart';

void main() {
  runApp(const FinSyncApp());
}

class FinSyncApp extends StatelessWidget {
  const FinSyncApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'FinSync Mobile',
      theme: FinSyncTheme.themeData,
      debugShowCheckedModeBanner: false,
      home: const MainNavigationScreen(),
    );
  }
}

class PublicKeyCache {
  static String? cachedPem;
}

class MainNavigationScreen extends StatefulWidget {
  final String? initialPublicKeyPem;

  const MainNavigationScreen({super.key, this.initialPublicKeyPem});

  @override
  State<MainNavigationScreen> createState() => _MainNavigationScreenState();
}

class _MainNavigationScreenState extends State<MainNavigationScreen> {
  int _currentIndex = 0;
  final ApiClient _apiClient = ApiClient();
  AsymmetricQRVerifier? _verifier;
  String _keyStatus = 'Loading NIST P-256 Public Key...';

  @override
  void initState() {
    super.initState();
    if (widget.initialPublicKeyPem != null) {
      PublicKeyCache.cachedPem = widget.initialPublicKeyPem;
      _verifier = AsymmetricQRVerifier.fromPem(widget.initialPublicKeyPem!);
      _keyStatus = 'NIST P-256 Public Key Cached (Offline Ready)';
    } else {
      _loadPublicKey();
    }
  }

  Future<void> _loadPublicKey() async {
    try {
      final pem = await _apiClient.fetchPublicKey();
      PublicKeyCache.cachedPem = pem;
      if (!mounted) return;
      setState(() {
        _verifier = AsymmetricQRVerifier.fromPem(pem);
        _keyStatus = 'NIST P-256 Public Key Cached (Offline Ready)';
      });
    } catch (e) {
      if (!mounted) return;
      final cached = PublicKeyCache.cachedPem;
      if (cached != null) {
        setState(() {
          _verifier = AsymmetricQRVerifier.fromPem(cached);
          _keyStatus = 'Using local public key cache (Offline Mode)';
        });
      } else {
        setState(() {
          _verifier = null;
          _keyStatus = 'Offline: Public key not cached yet';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final screens = [
      PayerScreen(apiClient: _apiClient, verifier: _verifier),
      CashierScreen(apiClient: _apiClient),
      CourierScreen(apiClient: _apiClient),
      _buildHealthScreen(),
    ];

    return Scaffold(
      appBar: AppBar(
        title: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              decoration: BoxDecoration(
                color: FinSyncTheme.primary,
                borderRadius: BorderRadius.circular(4),
              ),
              child: const Text('FinSync', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 14)),
            ),
            const SizedBox(width: 8),
            const Text('on EthSwitch', style: TextStyle(fontWeight: FontWeight.w300)),
          ],
        ),
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(24),
          child: Container(
            color: Colors.black26,
            width: double.infinity,
            padding: const EdgeInsets.symmetric(vertical: 4, horizontal: 16),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(Icons.lock, size: 12, color: _verifier != null ? FinSyncTheme.successGreen : FinSyncTheme.accentCyan),
                const SizedBox(width: 6),
                Text(_keyStatus, style: const TextStyle(fontSize: 10, color: FinSyncTheme.textMuted)),
              ],
            ),
          ),
        ),
      ),
      body: screens[_currentIndex],
      bottomNavigationBar: BottomNavigationBar(
        currentIndex: _currentIndex,
        onTap: (idx) => setState(() => _currentIndex = idx),
        backgroundColor: FinSyncTheme.cardBackground,
        selectedItemColor: FinSyncTheme.primary,
        unselectedItemColor: FinSyncTheme.textMuted,
        type: BottomNavigationBarType.fixed,
        items: const [
          BottomNavigationBarItem(icon: Icon(Icons.payment), label: 'Payer'),
          BottomNavigationBarItem(icon: Icon(Icons.point_of_sale), label: 'Cashier Till'),
          BottomNavigationBarItem(icon: Icon(Icons.local_shipping), label: 'Courier'),
          BottomNavigationBarItem(icon: Icon(Icons.health_and_safety), label: 'Rails'),
        ],
      ),
    );
  }

  Widget _buildHealthScreen() {
    return FutureBuilder<Map<String, bool>>(
      future: _apiClient.checkSystemHealth(),
      builder: (context, snapshot) {
        if (!snapshot.hasData) {
          return const Center(child: CircularProgressIndicator());
        }
        final services = snapshot.data!;
        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            const Text(
              'National Switch & Core Services Gateway Status',
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: FinSyncTheme.accentCyan),
            ),
            const SizedBox(height: 12),
            ...services.entries.map((entry) {
              return Card(
                child: ListTile(
                  leading: Icon(
                    entry.value ? Icons.check_circle : Icons.error,
                    color: entry.value ? FinSyncTheme.successGreen : FinSyncTheme.errorRed,
                  ),
                  title: Text(entry.key, style: const TextStyle(fontWeight: FontWeight.bold)),
                  trailing: Text(
                    entry.value ? 'ONLINE' : 'OFFLINE',
                    style: TextStyle(
                      fontWeight: FontWeight.bold,
                      color: entry.value ? FinSyncTheme.successGreen : FinSyncTheme.errorRed,
                    ),
                  ),
                ),
              );
            }),
          ],
        );
      },
    );
  }
}
