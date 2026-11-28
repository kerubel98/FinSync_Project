import 'package:flutter/material.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/finsync_theme.dart';
import '../../../core/theme/liquid_glass.dart';

/// Faithful 1:1 implementation of Cashier.dc.html ("Pending") and DayClose.dc.html ("Close day").
/// Cashier has no multi-tab bottom bar (matches Cashier.dc.html & DayClose.dc.html).
class CashierScreen extends StatefulWidget {
  final ApiClient apiClient;
  final Widget roleSwitcher;

  const CashierScreen({
    super.key,
    required this.apiClient,
    required this.roleSwitcher,
  });

  @override
  State<CashierScreen> createState() => _CashierScreenState();
}

class _CashierScreenState extends State<CashierScreen> {
  final List<Map<String, dynamic>> _pendingPayments = [];
  int _selectedIndex = 0;

  Future<void> _openCreateModal() async {
    final merchantCtrl = TextEditingController();
    final destCtrl = TextEditingController();
    final cashierCtrl = TextEditingController();
    final itemCtrl = TextEditingController();
    final qtyCtrl = TextEditingController(text: '1');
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
              const Text('New payment', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
              const SizedBox(height: 12),
              TextField(controller: merchantCtrl, decoration: const InputDecoration(labelText: 'Merchant ID')),
              const SizedBox(height: 10),
              TextField(controller: destCtrl, decoration: const InputDecoration(labelText: 'Merchant Account ID')),
              const SizedBox(height: 10),
              TextField(controller: cashierCtrl, decoration: const InputDecoration(labelText: 'Cashier ID')),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    flex: 2,
                    child: TextField(controller: itemCtrl, decoration: const InputDecoration(labelText: 'Item ID')),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: TextField(
                      controller: qtyCtrl,
                      keyboardType: TextInputType.number,
                      decoration: const InputDecoration(labelText: 'Qty'),
                    ),
                  ),
                ],
              ),
              if (err != null) ...[
                const SizedBox(height: 8),
                Text(err!, style: const TextStyle(color: FinSyncTheme.errorRed, fontSize: 12)),
              ],
              const SizedBox(height: 16),
              LiquidGlassButton(
                label: 'Issue QR',
                onPressed: () async {
                  final qty = int.tryParse(qtyCtrl.text.trim()) ?? 0;
                  if (merchantCtrl.text.trim().isEmpty ||
                      destCtrl.text.trim().isEmpty ||
                      cashierCtrl.text.trim().isEmpty ||
                      itemCtrl.text.trim().isEmpty ||
                      qty <= 0) {
                    setSheet(() => err = 'Enter all fields and positive quantity.');
                    return;
                  }
                  try {
                    final created = await widget.apiClient.createPayment(
                      merchantId: merchantCtrl.text.trim(),
                      destinationAccountId: destCtrl.text.trim(),
                      items: [{'itemId': itemCtrl.text.trim(), 'quantity': qty}],
                      cashierId: cashierCtrl.text.trim(),
                    );
                    final paymentId = created['id']?.toString() ?? created['paymentId'].toString();
                    final issued = await widget.apiClient.issuePaymentQr(paymentId);
                    if (!mounted) return;
                    setState(() {
                      _pendingPayments.insert(0, {
                        'paymentId': paymentId,
                        'merchantId': merchantCtrl.text.trim(),
                        'amount': created['totalAmount'] ?? created['amount'] ?? '—',
                        'qrToken': issued['qrToken'] ?? issued['token'] ?? '',
                      });
                      _selectedIndex = 0;
                    });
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

  Future<void> _openCloseDayModal() async {
    final merchantCtrl = TextEditingController();
    final sessionCtrl = TextEditingController();
    final countedCtrl = TextEditingController();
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
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text('Close day', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w700)),
                  LiquidGlassChip.ok('Books balance'),
                ],
              ),
              const SizedBox(height: 12),
              TextField(controller: merchantCtrl, decoration: const InputDecoration(labelText: 'Merchant ID')),
              const SizedBox(height: 10),
              TextField(controller: sessionCtrl, decoration: const InputDecoration(labelText: 'Till Session ID')),
              const SizedBox(height: 10),
              TextField(
                controller: countedCtrl,
                keyboardType: const TextInputType.numberWithOptions(decimal: true),
                decoration: const InputDecoration(labelText: 'Counted Cash (ETB)'),
              ),
              const SizedBox(height: 10),
              const Text(
                'The merchant sees this report. Amounts come from your books and cannot be edited.',
                style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
              ),
              if (err != null) ...[
                const SizedBox(height: 8),
                Text(err!, style: const TextStyle(color: FinSyncTheme.errorRed, fontSize: 12)),
              ],
              const SizedBox(height: 16),
              LiquidGlassButton(
                label: 'Close day',
                onPressed: () async {
                  final counted = double.tryParse(countedCtrl.text.trim());
                  if (merchantCtrl.text.trim().isEmpty || sessionCtrl.text.trim().isEmpty || counted == null) {
                    setSheet(() => err = 'Enter Merchant ID, Session ID, and counted cash.');
                    return;
                  }
                  try {
                    await widget.apiClient.closeTillSession(
                      merchantId: merchantCtrl.text.trim(),
                      sessionId: sessionCtrl.text.trim(),
                      countedCash: counted,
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

  @override
  Widget build(BuildContext context) {
    final selected = _pendingPayments.isNotEmpty ? _pendingPayments[_selectedIndex] : null;
    return Scaffold(
      backgroundColor: Colors.transparent,
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(20, 20, 20, 24),
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                const Text('Pending', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w700)),
                Row(
                  children: [
                    LiquidGlassChip.warn('${_pendingPayments.length} open'),
                    const SizedBox(width: 8),
                    widget.roleSwitcher,
                  ],
                ),
              ],
            ),
            const SizedBox(height: 14),
            if (_pendingPayments.isEmpty)
              LiquidGlassCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('No open till carts', style: TextStyle(fontWeight: FontWeight.w700)),
                    const SizedBox(height: 6),
                    const Text(
                      'Amount and account are set by the merchant. You cannot change them.',
                      style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
                    ),
                    const SizedBox(height: 14),
                    LiquidGlassButton(label: 'Create cart QR', onPressed: _openCreateModal),
                  ],
                ),
              )
            else ...[
              for (int i = 0; i < _pendingPayments.length; i++) ...[
                LiquidGlassCard(
                  selected: i == _selectedIndex,
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                  onTap: () => setState(() => _selectedIndex = i),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('Payment ${_pendingPayments[i]['paymentId']}',
                              style: const TextStyle(fontWeight: FontWeight.w700)),
                          Text('Assigned by ${_pendingPayments[i]['merchantId']}',
                              style: const TextStyle(color: FinSyncTheme.textMuted, fontSize: 13)),
                        ],
                      ),
                      Text('${_pendingPayments[i]['amount']}',
                          style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
                    ],
                  ),
                ),
                const SizedBox(height: 10),
              ],
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(24),
                ),
                child: Column(
                  children: [
                    const Icon(Icons.qr_code_2, size: 140, color: Color(0xFF14201A)),
                    const SizedBox(height: 6),
                    const Text('Show to the customer',
                        style: TextStyle(color: Color(0xFF14201A), fontWeight: FontWeight.w600)),
                    const Text('Works once · NIST P-256',
                        style: TextStyle(color: Color(0xFF46544C), fontSize: 13)),
                    if (selected != null && (selected['qrToken'] as String).isNotEmpty) ...[
                      const SizedBox(height: 6),
                      SelectableText(
                        selected['qrToken'] as String,
                        textAlign: TextAlign.center,
                        style: const TextStyle(color: Color(0xFF46544C), fontSize: 10),
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(height: 12),
              const Text(
                'Amount and account are set by the merchant. You cannot change them.',
                style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
              ),
              const SizedBox(height: 14),
              LiquidGlassButton(
                label: 'Request cancellation',
                secondary: true,
                onPressed: () {
                  setState(() {
                    _pendingPayments.removeAt(_selectedIndex);
                    _selectedIndex = 0;
                  });
                },
              ),
            ],
            const SizedBox(height: 12),
            Center(
              child: GestureDetector(
                onTap: _openCloseDayModal,
                child: const Text(
                  'Close day when all items are settled or cancelled',
                  style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
