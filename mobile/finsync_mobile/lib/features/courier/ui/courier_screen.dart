import 'package:flutter/material.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/finsync_theme.dart';
import '../../../core/theme/liquid_glass.dart';

/// Faithful 1:1 implementation of Escrow.dc.html, CourierBox.dc.html, and Handover.dc.html.
/// Bottom navigation: Orders | Earnings | Account (3 tabs).
class CourierScreen extends StatefulWidget {
  final ApiClient apiClient;
  final Widget roleSwitcher;

  const CourierScreen({
    super.key,
    required this.apiClient,
    required this.roleSwitcher,
  });

  @override
  State<CourierScreen> createState() => _CourierScreenState();
}

class _CourierScreenState extends State<CourierScreen> {
  int _tab = 0; // 0: Orders, 1: Earnings, 2: Account
  final _courierIdCtrl = TextEditingController();
  Map<String, dynamic>? _portalOrder;
  Map<String, dynamic>? _assignedOrder;
  String? _handoverToken;
  String? _status;

  @override
  void dispose() {
    _courierIdCtrl.dispose();
    super.dispose();
  }

  Future<void> _openLookupOrderModal() async {
    final orderCtrl = TextEditingController();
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
              const Text('Find delivery order', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
              const SizedBox(height: 12),
              TextField(controller: orderCtrl, decoration: const InputDecoration(labelText: 'Delivery Order ID')),
              if (err != null) ...[
                const SizedBox(height: 8),
                Text(err!, style: const TextStyle(color: FinSyncTheme.errorRed, fontSize: 12)),
              ],
              const SizedBox(height: 16),
              LiquidGlassButton(
                label: 'Load order',
                onPressed: () async {
                  try {
                    final portal = await widget.apiClient.fetchDeliveryPortalView(orderCtrl.text.trim());
                    if (!mounted) return;
                    setState(() => _portalOrder = portal);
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

  Future<void> _pickUpOrder() async {
    if (_portalOrder == null) return;
    final cid = _courierIdCtrl.text.trim();
    if (cid.isEmpty) {
      setState(() {
        _tab = 2; // Jump to Account tab to set Courier ID
        _status = 'Set your Courier ID in Account before picking up an order.';
      });
      return;
    }
    try {
      final oid = _portalOrder!['orderId'].toString();
      await widget.apiClient.assignDeliveryCourier(oid, cid);
      final view = await widget.apiClient.fetchDeliveryCourierView(oid, cid);
      if (!mounted) return;
      setState(() {
        _assignedOrder = view;
        _status = 'Assigned to $cid';
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _status = e.toString());
    }
  }

  Future<void> _openHandoverModal() async {
    if (_assignedOrder == null) return;
    final oid = _assignedOrder!['orderId'].toString();
    final latCtrl = TextEditingController();
    final lngCtrl = TextEditingController();
    final scanTokenCtrl = TextEditingController();
    bool showMyCode = true;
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
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Text('Handover', style: TextStyle(fontSize: 24, fontWeight: FontWeight.w700)),
                    GestureDetector(
                      onTap: () => Navigator.of(ctx).pop(),
                      child: const Text('Close', style: TextStyle(color: FinSyncTheme.textMuted)),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    _PillToggle(
                      label: 'Show my code',
                      active: showMyCode,
                      onTap: () => setSheet(() => showMyCode = true),
                    ),
                    const SizedBox(width: 8),
                    _PillToggle(
                      label: 'Scan customer’s code',
                      active: !showMyCode,
                      onTap: () => setSheet(() => showMyCode = false),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                if (showMyCode) ...[
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(24),
                    ),
                    child: Column(
                      children: [
                        const Icon(Icons.qr_code_2, size: 140, color: Color(0xFF14201A)),
                        const SizedBox(height: 6),
                        const Text('Let the customer scan this',
                            style: TextStyle(color: Color(0xFF14201A), fontWeight: FontWeight.w600)),
                        if (_handoverToken != null) ...[
                          const SizedBox(height: 4),
                          SelectableText(
                            _handoverToken!,
                            textAlign: TextAlign.center,
                            style: const TextStyle(color: Color(0xFF46544C), fontSize: 10),
                          ),
                        ],
                      ],
                    ),
                  ),
                  const SizedBox(height: 12),
                  LiquidGlassButton(
                    label: 'Issue Handover Code',
                    onPressed: () async {
                      try {
                        final res = await widget.apiClient.issueDeliveryHandoverCode(
                          oid,
                          _courierIdCtrl.text.trim().isEmpty ? 'COURIER' : _courierIdCtrl.text.trim(),
                        );
                        setSheet(() => _handoverToken = res['handoverToken']?.toString());
                      } catch (e) {
                        setSheet(() => err = e.toString());
                      }
                    },
                  ),
                ] else ...[
                  TextField(controller: scanTokenCtrl, decoration: const InputDecoration(labelText: 'Customer Code')),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: latCtrl,
                          keyboardType: const TextInputType.numberWithOptions(decimal: true),
                          decoration: const InputDecoration(labelText: 'GPS Latitude'),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: TextField(
                          controller: lngCtrl,
                          keyboardType: const TextInputType.numberWithOptions(decimal: true),
                          decoration: const InputDecoration(labelText: 'GPS Longitude'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  LiquidGlassButton(
                    label: 'Verify Proximity (<= 100m)',
                    onPressed: () async {
                      final lat = double.tryParse(latCtrl.text.trim());
                      final lng = double.tryParse(lngCtrl.text.trim());
                      if (lat == null || lng == null || scanTokenCtrl.text.trim().isEmpty) {
                        setSheet(() => err = 'Enter code and valid GPS coordinates.');
                        return;
                      }
                      try {
                        final res = await widget.apiClient.startDeliveryHandover(
                          orderId: oid,
                          token: scanTokenCtrl.text.trim(),
                          scannedBy: _courierIdCtrl.text.trim().isEmpty ? 'COURIER' : _courierIdCtrl.text.trim(),
                          lat: lat,
                          lng: lng,
                        );
                        if (!mounted) return;
                        setState(() => _status = 'Handover started (${res['status']}).');
                        if (ctx.mounted) Navigator.of(ctx).pop();
                      } catch (e) {
                        setSheet(() => err = e.toString());
                      }
                    },
                  ),
                ],
                const SizedBox(height: 10),
                const Text(
                  'The customer sees the item photo on their phone and approves. Payment happens only after they approve.',
                  style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
                ),
                if (err != null) ...[
                  const SizedBox(height: 8),
                  Text(err!, style: const TextStyle(color: FinSyncTheme.errorRed, fontSize: 12)),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.transparent,
      body: SafeArea(
        bottom: false,
        child: switch (_tab) {
          0 => _buildOrdersTab(),
          1 => _buildEarningsTab(),
          _ => _buildAccountTab(),
        },
      ),
      bottomNavigationBar: LiquidGlassBottomBar(
        currentIndex: _tab,
        onTap: (i) => setState(() => _tab = i),
        items: const [
          LiquidGlassNavItem(icon: Icons.local_shipping_outlined, label: 'Orders'),
          LiquidGlassNavItem(icon: Icons.payments_outlined, label: 'Earnings'),
          LiquidGlassNavItem(icon: Icons.person_outline, label: 'Account'),
        ],
      ),
    );
  }

  Widget _buildOrdersTab() {
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 24),
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Flexible(
              child: Text(
                'Open orders',
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 26, fontWeight: FontWeight.w700),
              ),
            ),
            const SizedBox(width: 8),
            widget.roleSwitcher,
          ],
        ),
        const SizedBox(height: 14),
        if (_portalOrder == null)
          LiquidGlassCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('No open orders loaded', style: TextStyle(fontWeight: FontWeight.w700)),
                const SizedBox(height: 6),
                const Text(
                  'Load an accepted order from delivery-service (:3006) to view pickup and drop-off zones.',
                  style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
                ),
                const SizedBox(height: 12),
                LiquidGlassButton(label: 'Load open order', onPressed: _openLookupOrderModal),
              ],
            ),
          )
        else
          LiquidGlassCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      '${_portalOrder!['pickupArea'] ?? ''} → ${_portalOrder!['dropoffArea'] ?? ''}',
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                    LiquidGlassChip.ok('Funds locked'),
                  ],
                ),
                const SizedBox(height: 4),
                Text(
                  'Order ${_portalOrder!['orderId']} · confirmed by merchant',
                  style: const TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
                ),
                const SizedBox(height: 12),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Text('Your fee', style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13)),
                    Text(
                      'ETB ${_portalOrder!['courierFee'] ?? '—'}',
                      style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700, color: FinSyncTheme.primary),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                LiquidGlassButton(label: 'Pick up order', onPressed: _pickUpOrder),
              ],
            ),
          ),
        const SizedBox(height: 16),
        const Text('In progress', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
        const SizedBox(height: 8),
        LiquidGlassCard(
          selected: _assignedOrder != null,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Flexible(
                    child: Text(
                      _assignedOrder != null ? 'Order ${_assignedOrder!['orderId']}' : 'No order in progress',
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                  ),
                  const SizedBox(width: 8),
                  LiquidGlassChip.warn(_assignedOrder?['status']?.toString() ?? 'Idle'),
                ],
              ),
              const SizedBox(height: 6),
              const Text(
                'The customer scans the code on the package at the drop-off point. Payment releases after the scan.',
                style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
              ),
              if (_assignedOrder != null) ...[
                const SizedBox(height: 12),
                LiquidGlassButton(label: 'Handover', onPressed: _openHandoverModal),
              ],
            ],
          ),
        ),
        if (_status != null) ...[
          const SizedBox(height: 10),
          Text(_status!, style: const TextStyle(color: FinSyncTheme.textMuted, fontSize: 12)),
        ],
      ],
    );
  }

  Widget _buildEarningsTab() {
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 24),
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text('Earnings', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w700)),
            widget.roleSwitcher,
          ],
        ),
        const SizedBox(height: 14),
        const LiquidGlassCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Settled delivery fees', style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13)),
              SizedBox(height: 4),
              Text('ETB —', style: TextStyle(fontSize: 32, fontWeight: FontWeight.w700, color: FinSyncTheme.primary)),
              SizedBox(height: 6),
              Text(
                'Delivery fees settle automatically after customer visual inspection approval (INV-7).',
                style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildAccountTab() {
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 24),
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text('Account', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w700)),
            widget.roleSwitcher,
          ],
        ),
        const SizedBox(height: 14),
        LiquidGlassCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Courier profile', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
              const SizedBox(height: 10),
              TextField(
                controller: _courierIdCtrl,
                decoration: const InputDecoration(labelText: 'Courier ID'),
              ),
              const SizedBox(height: 12),
              LiquidGlassButton(
                label: 'Save courier ID',
                onPressed: () {
                  setState(() => _status = 'Courier ID set to ${_courierIdCtrl.text.trim()}');
                },
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _PillToggle extends StatelessWidget {
  final String label;
  final bool active;
  final VoidCallback onTap;

  const _PillToggle({required this.label, required this.active, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
        decoration: BoxDecoration(
          color: active ? FinSyncTheme.primary : Colors.transparent,
          borderRadius: BorderRadius.circular(22),
          border: Border.all(color: active ? FinSyncTheme.primary : Colors.white.withValues(alpha: 0.35)),
        ),
        child: Text(
          label,
          style: TextStyle(
            color: active ? const Color(0xFF0F142A) : Colors.white,
            fontWeight: active ? FontWeight.w600 : FontWeight.w400,
            fontSize: 13,
          ),
        ),
      ),
    );
  }
}
