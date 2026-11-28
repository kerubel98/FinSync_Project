import 'package:flutter/material.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/finsync_theme.dart';
import '../../../core/theme/liquid_glass.dart';

/// Faithful 1:1 implementation of Accounts.dc.html, OrderBox.dc.html,
/// Inventory.dc.html, Cashiers.dc.html, and MerchantCashflow.dc.html.
class MerchantShell extends StatefulWidget {
  final ApiClient apiClient;
  final Widget roleSwitcher;

  const MerchantShell({
    super.key,
    required this.apiClient,
    required this.roleSwitcher,
  });

  @override
  State<MerchantShell> createState() => _MerchantShellState();
}

class _MerchantShellState extends State<MerchantShell> {
  int _tab = 0; // 0: Overview, 1: Orders, 2: Items, 3: Cashiers, 4: Books
  final _merchantIdCtrl = TextEditingController();
  List<dynamic> _items = const [];
  String? _statusNote;

  @override
  void dispose() {
    _merchantIdCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadMerchantItems() async {
    try {
      final list = await widget.apiClient.searchCatalog(query: _merchantIdCtrl.text.trim());
      if (!mounted) return;
      setState(() => _items = list);
    } catch (e) {
      if (!mounted) return;
      setState(() => _statusNote = e.toString());
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.transparent,
      body: SafeArea(
        bottom: false,
        child: switch (_tab) {
          0 => _buildOverview(),
          1 => _buildOrders(),
          2 => _buildItems(),
          3 => _buildCashiers(),
          _ => _buildBooks(),
        },
      ),
      bottomNavigationBar: LiquidGlassBottomBar(
        currentIndex: _tab,
        onTap: (i) {
          setState(() => _tab = i);
          if (i == 2 && _items.isEmpty) _loadMerchantItems();
        },
        items: const [
          LiquidGlassNavItem(icon: Icons.dashboard_outlined, label: 'Overview'),
          LiquidGlassNavItem(icon: Icons.inbox_outlined, label: 'Orders'),
          LiquidGlassNavItem(icon: Icons.inventory_2_outlined, label: 'Items'),
          LiquidGlassNavItem(icon: Icons.badge_outlined, label: 'Cashiers'),
          LiquidGlassNavItem(icon: Icons.menu_book_outlined, label: 'Books'),
        ],
      ),
    );
  }

  Widget _buildOverview() {
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 24),
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Merchant', style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13)),
                  Text(
                    _merchantIdCtrl.text.trim().isEmpty ? 'Merchant account' : _merchantIdCtrl.text.trim(),
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w700),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            widget.roleSwitcher,
          ],
        ),
        const SizedBox(height: 14),
        LiquidGlassCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Sales today', style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13)),
              const SizedBox(height: 4),
              const Text('ETB —', style: TextStyle(fontSize: 34, fontWeight: FontWeight.w700)),
              const SizedBox(height: 6),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Flexible(
                    child: Text(
                      'Settled to authorized bank',
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
                    ),
                  ),
                  const SizedBox(width: 8),
                  LiquidGlassChip.ok('Books balanced'),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        LiquidGlassCard(
          child: TextField(
            controller: _merchantIdCtrl,
            decoration: const InputDecoration(labelText: 'Merchant ID'),
            onSubmitted: (_) => setState(() {}),
          ),
        ),
        const SizedBox(height: 12),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text('Governance: Strict', style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13)),
            if (_statusNote != null)
              Text(_statusNote!, style: const TextStyle(color: FinSyncTheme.textMuted, fontSize: 12)),
          ],
        ),
      ],
    );
  }

  Widget _buildOrders() {
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 24),
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text('Order box', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w700)),
            widget.roleSwitcher,
          ],
        ),
        const SizedBox(height: 12),
        const LiquidGlassCard(
          child: Text(
            'Accepted orders appear in the delivery portal for couriers. Use Dispatch when a courier scans pickup.',
            style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
          ),
        ),
        const SizedBox(height: 12),
        LiquidGlassButton(
          label: 'Scan pickup code',
          secondary: true,
          onPressed: _openDispatchModal,
        ),
      ],
    );
  }

  Future<void> _openDispatchModal() async {
    final orderCtrl = TextEditingController();
    final tokenCtrl = TextEditingController();
    String? err;

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: const Color(0xFF141B36),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheet) => Padding(
          padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.of(ctx).viewInsets.bottom + 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Scan pickup code', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w700)),
              const SizedBox(height: 12),
              TextField(controller: orderCtrl, decoration: const InputDecoration(labelText: 'Delivery Order ID')),
              const SizedBox(height: 10),
              TextField(controller: tokenCtrl, decoration: const InputDecoration(labelText: 'Courier Pickup Token')),
              const SizedBox(height: 10),
              const Text(
                'When you confirm, the customer is told the order is on its way.',
                style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
              ),
              if (err != null) ...[
                const SizedBox(height: 8),
                Text(err!, style: const TextStyle(color: FinSyncTheme.errorRed, fontSize: 12)),
              ],
              const SizedBox(height: 16),
              LiquidGlassButton(
                label: 'Confirm dispatch',
                onPressed: () async {
                  try {
                    await widget.apiClient.dispatchDeliveryOrder(
                      orderId: orderCtrl.text.trim(),
                      token: tokenCtrl.text.trim(),
                      scannedByMerchantId: _merchantIdCtrl.text.trim().isEmpty
                          ? 'MERCHANT'
                          : _merchantIdCtrl.text.trim(),
                    );
                    if (ctx.mounted) Navigator.of(ctx).pop();
                  } catch (e) {
                    setSheet(() => err = e.toString());
                  }
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildItems() {
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 24),
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text('Items', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w700)),
            widget.roleSwitcher,
          ],
        ),
        const SizedBox(height: 8),
        const Text(
          'Prices here are live. Item QR codes never need reprinting when a price changes.',
          style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
        ),
        const SizedBox(height: 12),
        LiquidGlassCard(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          child: _items.isEmpty
              ? const Text('No catalog items returned by catalog-service (:3010).',
                  style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13))
              : Column(
                  children: [
                    for (int i = 0; i < _items.length; i++) ...[
                      if (i > 0) Divider(color: Colors.white.withValues(alpha: 0.16)),
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 8),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(_items[i]['name']?.toString() ?? '',
                                style: const TextStyle(fontWeight: FontWeight.w700)),
                            Text('${_items[i]['price']?['amount'] ?? _items[i]['price'] ?? ''}',
                                style: const TextStyle(fontWeight: FontWeight.w700)),
                          ],
                        ),
                      ),
                    ],
                  ],
                ),
        ),
      ],
    );
  }

  Widget _buildCashiers() {
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 24),
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text('Cashiers', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w700)),
            widget.roleSwitcher,
          ],
        ),
        const SizedBox(height: 8),
        const Text(
          'People who own another business cannot be added as cashiers.',
          style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
        ),
        const SizedBox(height: 14),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text('Governance', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
            LiquidGlassChip.warn('Strict'),
          ],
        ),
        const SizedBox(height: 8),
        LiquidGlassCard(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
          child: Column(
            children: [
              const ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text('Cart payments need approval', style: TextStyle(fontSize: 14)),
                trailing: Text('On', style: TextStyle(color: FinSyncTheme.primary, fontWeight: FontWeight.w700)),
              ),
              Divider(color: Colors.white.withValues(alpha: 0.16), height: 1),
              const ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text('Cashiers can give discounts', style: TextStyle(fontSize: 14)),
                trailing: Text('Off', style: TextStyle(color: FinSyncTheme.textMuted, fontWeight: FontWeight.w700)),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildBooks() {
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 24),
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text('Books', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w700)),
            widget.roleSwitcher,
          ],
        ),
        const SizedBox(height: 12),
        LiquidGlassCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text('Settled to your accounts today',
                      style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13)),
                  LiquidGlassChip.ok('Books balanced'),
                ],
              ),
              const SizedBox(height: 6),
              const Text('ETB —',
                  style: TextStyle(fontSize: 30, fontWeight: FontWeight.w700, color: FinSyncTheme.primary)),
            ],
          ),
        ),
      ],
    );
  }
}
