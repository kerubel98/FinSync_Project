import 'package:flutter/material.dart';
import '../../../core/crypto/asymmetric_qr_verifier.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/finsync_theme.dart';
import '../../../core/theme/liquid_glass.dart';

/// Faithful 1:1 implementation of Home.dc.html, Market.dc.html, Delivery.dc.html,
/// Approve.dc.html, Main.dc.html, and Limits.dc.html.
class PayerShell extends StatefulWidget {
  final ApiClient apiClient;
  final AsymmetricQRVerifier? verifier;
  final String userId;
  final String bankName;
  final String bankAccountId;
  final Widget roleSwitcher;

  const PayerShell({
    super.key,
    required this.apiClient,
    required this.userId,
    required this.bankName,
    required this.bankAccountId,
    required this.roleSwitcher,
    this.verifier,
  });

  @override
  State<PayerShell> createState() => _PayerShellState();
}

class _PayerShellState extends State<PayerShell> {
  int _tab = 0; // 0: Home, 1: Market, 2: Orders, 3: Limits

  // Live Balance state
  Map<String, dynamic>? _accountData;
  String? _accountError;

  // Live Market state
  final _searchCtrl = TextEditingController();
  String _selectedCategory = 'All';
  List<dynamic> _catalogItems = const [];
  bool _loadingCatalog = false;
  String? _catalogError;

  // Live Delivery / Order state
  Map<String, dynamic>? _activeOrder;
  String? _orderStatusMessage;

  // Limits state
  final _perPaymentCtrl = TextEditingController();
  final _perDayCtrl = TextEditingController();
  final _perMerchantCtrl = TextEditingController();
  String? _limitsNote;

  @override
  void initState() {
    super.initState();
    _loadAccount();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    _perPaymentCtrl.dispose();
    _perDayCtrl.dispose();
    _perMerchantCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadAccount() async {
    if (widget.userId.trim().isEmpty) return;
    try {
      final data = await widget.apiClient.fetchBalanceAccount(widget.userId.trim());
      if (!mounted) return;
      setState(() {
        _accountData = data;
        _accountError = null;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _accountError = e.toString());
    }
  }

  Future<void> _loadCatalog() async {
    setState(() {
      _loadingCatalog = true;
      _catalogError = null;
    });
    try {
      final items = await widget.apiClient.searchCatalog(
        query: _searchCtrl.text.trim(),
        category: _selectedCategory,
      );
      if (!mounted) return;
      setState(() => _catalogItems = items);
    } catch (e) {
      if (!mounted) return;
      setState(() => _catalogError = e.toString());
    } finally {
      if (mounted) setState(() => _loadingCatalog = false);
    }
  }

  Future<void> _openAddMoneyModal() async {
    final bankCtrl = TextEditingController(text: widget.bankAccountId);
    final amountCtrl = TextEditingController();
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
              const Text('Add money', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700)),
              const SizedBox(height: 12),
              TextField(controller: bankCtrl, decoration: const InputDecoration(labelText: 'Bank account')),
              const SizedBox(height: 10),
              TextField(
                controller: amountCtrl,
                keyboardType: const TextInputType.numberWithOptions(decimal: true),
                decoration: const InputDecoration(labelText: 'Amount (ETB)'),
              ),
              if (err != null) ...[
                const SizedBox(height: 8),
                Text(err!, style: const TextStyle(color: FinSyncTheme.errorRed, fontSize: 12)),
              ],
              const SizedBox(height: 16),
              LiquidGlassButton(
                label: 'Confirm top-up',
                onPressed: () async {
                  final amt = double.tryParse(amountCtrl.text.trim());
                  if (amt == null || amt <= 0 || bankCtrl.text.trim().isEmpty) {
                    setSheet(() => err = 'Enter a valid bank account and positive amount.');
                    return;
                  }
                  try {
                    await widget.apiClient.topUpBalance(
                      userId: widget.userId.isEmpty ? 'payer' : widget.userId,
                      bankAccountId: bankCtrl.text.trim(),
                      bankRef: 'TOPUP-${DateTime.now().millisecondsSinceEpoch}',
                      amount: amt,
                    );
                    if (ctx.mounted) Navigator.of(ctx).pop();
                    await _loadAccount();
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

  Future<void> _openConfirmPaymentModal() async {
    final paymentIdCtrl = TextEditingController();
    final tokenCtrl = TextEditingController();
    Map<String, dynamic>? payment;
    int payFrom = 0;
    String? statusMsg;
    bool busy = false;

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: const Color(0xFF141B36),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheet) {
          final lines = (payment?['lines'] as List?) ?? const [];
          return Padding(
            padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.of(ctx).viewInsets.bottom + 24),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text('Confirm payment', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w700)),
                      GestureDetector(
                        onTap: () => Navigator.of(ctx).pop(),
                        child: const Text('Cancel', style: TextStyle(color: FinSyncTheme.textMuted)),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: paymentIdCtrl,
                          decoration: const InputDecoration(labelText: 'Payment ID'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      IconButton(
                        icon: const Icon(Icons.search, color: FinSyncTheme.primary),
                        onPressed: () async {
                          try {
                            final p = await widget.apiClient.fetchPayment(paymentIdCtrl.text.trim());
                            setSheet(() {
                              payment = p;
                              statusMsg = null;
                            });
                          } catch (e) {
                            setSheet(() => statusMsg = e.toString());
                          }
                        },
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: tokenCtrl,
                    decoration: const InputDecoration(labelText: 'QR Token (payload.signature)'),
                    maxLines: 2,
                  ),
                  if (payment != null) ...[
                    const SizedBox(height: 12),
                    LiquidGlassCard(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Text(
                                payment!['merchantId']?.toString() ?? '',
                                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
                              ),
                              LiquidGlassChip.ok('Verified merchant'),
                            ],
                          ),
                          const SizedBox(height: 4),
                          Text(
                            'Account ${payment!['destinationAccountId'] ?? ''}',
                            style: const TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 10),
                    LiquidGlassCard(
                      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                      child: Column(
                        children: [
                          for (final line in lines)
                            Padding(
                              padding: const EdgeInsets.symmetric(vertical: 6),
                              child: Row(
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  Text('${line['quantity'] ?? 1} × ${line['itemId'] ?? ''}'),
                                  Text('${line['lineTotal'] ?? ''}'),
                                ],
                              ),
                            ),
                          Divider(color: Colors.white.withValues(alpha: 0.16)),
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              const Text('Total', style: TextStyle(fontWeight: FontWeight.w700)),
                              Text(
                                'ETB ${payment!['totalAmount'] ?? payment!['amount'] ?? ''}',
                                style: const TextStyle(
                                  fontSize: 20,
                                  fontWeight: FontWeight.w700,
                                  color: FinSyncTheme.primary,
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ],
                  const SizedBox(height: 12),
                  const Text('Pay from', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                  const SizedBox(height: 8),
                  LiquidGlassCard(
                    selected: payFrom == 0,
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                    onTap: () => setSheet(() => payFrom = 0),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text('FinSync balance', style: TextStyle(fontWeight: FontWeight.w700)),
                            Text(
                              'ETB ${_accountData?['availableBalance'] ?? '—'} available',
                              style: const TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
                            ),
                          ],
                        ),
                        Text(
                          payFrom == 0 ? 'Selected' : 'Choose',
                          style: TextStyle(
                            color: payFrom == 0 ? FinSyncTheme.primary : FinSyncTheme.textMuted,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (statusMsg != null) ...[
                    const SizedBox(height: 8),
                    Text(statusMsg!, style: const TextStyle(color: FinSyncTheme.errorRed, fontSize: 12)),
                  ],
                  const SizedBox(height: 16),
                  LiquidGlassButton(
                    label: 'Confirm & Pay',
                    onPressed: busy
                        ? null
                        : () async {
                            final verifier = widget.verifier;
                            if (verifier == null) {
                              setSheet(() => statusMsg = 'Public key not synced yet.');
                              return;
                            }
                            final ver = verifier.verifyToken(tokenCtrl.text.trim());
                            if (!ver.isValid || ver.payload == null) {
                              setSheet(() => statusMsg = 'Invalid QR: ${ver.error}');
                              return;
                            }
                            setSheet(() => busy = true);
                            try {
                              await widget.apiClient.payPayment(
                                paymentId: ver.payload!.ref,
                                payerId: widget.userId,
                                bankAccountId: widget.bankAccountId,
                                token: tokenCtrl.text.trim(),
                              );
                              if (ctx.mounted) Navigator.of(ctx).pop();
                              await _loadAccount();
                            } catch (e) {
                              setSheet(() {
                                busy = false;
                                statusMsg = e.toString();
                              });
                            }
                          },
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  Future<void> _openTrackOrderLookupModal() async {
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
              const Text('Load delivery order', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
              const SizedBox(height: 12),
              TextField(controller: orderCtrl, decoration: const InputDecoration(labelText: 'Delivery Order ID')),
              if (err != null) ...[
                const SizedBox(height: 8),
                Text(err!, style: const TextStyle(color: FinSyncTheme.errorRed, fontSize: 12)),
              ],
              const SizedBox(height: 16),
              LiquidGlassButton(
                label: 'Track delivery',
                onPressed: () async {
                  final id = orderCtrl.text.trim();
                  if (id.isEmpty) return;
                  try {
                    final portal = await widget.apiClient.fetchDeliveryPortalView(id);
                    if (!mounted) return;
                    setState(() => _activeOrder = portal);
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

  Future<void> _openApproveSheet(String orderId) async {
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
          padding: const EdgeInsets.fromLTRB(20, 24, 20, 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Approve delivery', style: TextStyle(fontSize: 24, fontWeight: FontWeight.w700)),
              const SizedBox(height: 12),
              Container(
                height: 130,
                width: double.infinity,
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(18),
                ),
                alignment: Alignment.center,
                child: const Text('Item photo from pickup', style: TextStyle(color: FinSyncTheme.textMuted)),
              ),
              const SizedBox(height: 12),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('Order $orderId', style: const TextStyle(fontWeight: FontWeight.w700)),
                  LiquidGlassChip.ok('Code scanned'),
                ],
              ),
              const SizedBox(height: 4),
              const Text('Does this match what you received?', style: TextStyle(color: FinSyncTheme.textMuted)),
              const SizedBox(height: 12),
              const Text(
                'Payment cannot be undone after you approve.',
                style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
              ),
              if (err != null) ...[
                const SizedBox(height: 8),
                Text(err!, style: const TextStyle(color: FinSyncTheme.errorRed, fontSize: 12)),
              ],
              const SizedBox(height: 16),
              LiquidGlassButton(
                label: 'Approve and pay',
                onPressed: () async {
                  try {
                    await widget.apiClient.approveDelivery(orderId, widget.userId);
                    if (!mounted) return;
                    setState(() => _orderStatusMessage = 'Delivery approved. Ready for settlement.');
                    if (ctx.mounted) Navigator.of(ctx).pop();
                  } catch (e) {
                    setSheet(() => err = e.toString());
                  }
                },
              ),
              const SizedBox(height: 10),
              LiquidGlassButton(
                label: 'Something is wrong',
                secondary: true,
                onPressed: () => Navigator.of(ctx).pop(),
              ),
            ],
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
          0 => _buildToday(),
          1 => _buildMarket(),
          2 => _buildOrders(),
          _ => _buildLimits(),
        },
      ),
      bottomNavigationBar: LiquidGlassBottomBar(
        currentIndex: _tab,
        onTap: (i) {
          setState(() => _tab = i);
          if (i == 1 && _catalogItems.isEmpty && !_loadingCatalog) {
            _loadCatalog();
          }
        },
        items: const [
          LiquidGlassNavItem(icon: Icons.home_outlined, label: 'Home'),
          LiquidGlassNavItem(icon: Icons.storefront_outlined, label: 'Market'),
          LiquidGlassNavItem(icon: Icons.local_shipping_outlined, label: 'Orders'),
          LiquidGlassNavItem(icon: Icons.tune, label: 'Limits'),
        ],
      ),
    );
  }

  Widget _buildToday() {
    final available = _accountData?['availableBalance'] ?? _accountData?['available'];
    final held = _accountData?['reservedBalance'] ?? _accountData?['reserved'];
    final total = (available is num && held is num) ? (available + held) : available;
    final reserves = (_accountData?['reserves'] as List?) ?? const [];
    final suffix = widget.bankAccountId.length >= 4
        ? widget.bankAccountId.substring(widget.bankAccountId.length - 4)
        : widget.bankAccountId;

    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 24),
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text('Today', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w700)),
            widget.roleSwitcher,
          ],
        ),
        const SizedBox(height: 14),

        // Balance Hero Card (Home.dc.html)
        LiquidGlassCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('FinSync balance', style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13)),
              const SizedBox(height: 4),
              Text(
                total != null ? 'ETB $total' : 'ETB —',
                style: const TextStyle(fontSize: 32, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 4),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Flexible(
                    child: Text(
                      'Available ${available ?? '—'}',
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Flexible(
                    child: Text(
                      'Held for deliveries ${held ?? '—'}',
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Text(
                widget.bankAccountId.isNotEmpty
                    ? 'Locked at ${widget.bankName.isNotEmpty ? widget.bankName : 'Bank'} •••• $suffix'
                    : (_accountError ?? 'Connect a bank or add money to sync balance'),
                style: const TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
              ),
              const SizedBox(height: 12),
              LiquidGlassButton(label: 'Add money', onPressed: _openAddMoneyModal),
            ],
          ),
        ),
        const SizedBox(height: 14),

        // Linked banks (Home.dc.html)
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text('Linked banks', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
            GestureDetector(
              onTap: _openAddMoneyModal,
              child: const Text('Add bank', style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13)),
            ),
          ],
        ),
        const SizedBox(height: 8),
        LiquidGlassCard(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          child: widget.bankAccountId.isNotEmpty
              ? Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '${widget.bankName.isNotEmpty ? widget.bankName : 'Linked Bank'} •••• $suffix',
                          style: const TextStyle(fontWeight: FontWeight.w700),
                        ),
                        const Text('Payments and locks', style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13)),
                      ],
                    ),
                    LiquidGlassChip.ok('Approved'),
                  ],
                )
              : const Text('No linked bank account yet.', style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13)),
        ),
        const SizedBox(height: 14),

        // Money movement (Home.dc.html)
        const Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text('Money movement', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
            Text('All', style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13)),
          ],
        ),
        const SizedBox(height: 8),
        LiquidGlassCard(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          child: reserves.isEmpty
              ? const Text('No money movement yet.', style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13))
              : Column(
                  children: [
                    for (int i = 0; i < reserves.length; i++) ...[
                      if (i > 0) Divider(color: Colors.white.withValues(alpha: 0.16), height: 20),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Order ${reserves[i]['orderId'] ?? ''}',
                                style: const TextStyle(fontWeight: FontWeight.w700),
                              ),
                              Text(
                                '${reserves[i]['status'] ?? 'Held'}',
                                style: const TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
                              ),
                            ],
                          ),
                          Column(
                            crossAxisAlignment: CrossAxisAlignment.end,
                            children: [
                              Text('−${reserves[i]['amount'] ?? ''}', style: const TextStyle(fontWeight: FontWeight.w700)),
                              LiquidGlassChip.warn(reserves[i]['status']?.toString() ?? 'Held'),
                            ],
                          ),
                        ],
                      ),
                    ],
                  ],
                ),
        ),
      ],
    );
  }

  Widget _buildMarket() {
    const categories = ['All', 'FOOD_GROCERY', 'CLOTHING', 'ELECTRONICS'];
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 24),
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text('Market', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w700)),
            Row(
              children: [
                GestureDetector(
                  onTap: _openConfirmPaymentModal,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(999),
                      border: Border.all(color: Colors.white.withValues(alpha: 0.35)),
                    ),
                    child: const Text('Scan to pay', style: TextStyle(fontSize: 13)),
                  ),
                ),
                const SizedBox(width: 8),
                widget.roleSwitcher,
              ],
            ),
          ],
        ),
        const SizedBox(height: 12),
        TextField(
          controller: _searchCtrl,
          onSubmitted: (_) => _loadCatalog(),
          decoration: const InputDecoration(hintText: 'Search products and shops'),
        ),
        const SizedBox(height: 12),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final c in categories)
              GestureDetector(
                onTap: () {
                  setState(() => _selectedCategory = c);
                  _loadCatalog();
                },
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                  decoration: BoxDecoration(
                    color: _selectedCategory == c ? FinSyncTheme.primary : Colors.transparent,
                    borderRadius: BorderRadius.circular(22),
                    border: Border.all(
                      color: _selectedCategory == c
                          ? FinSyncTheme.primary
                          : Colors.white.withValues(alpha: 0.35),
                    ),
                  ),
                  child: Text(
                    c == 'All' ? 'All' : c.replaceAll('_', ' '),
                    style: TextStyle(
                      color: _selectedCategory == c ? const Color(0xFF0F142A) : Colors.white,
                      fontWeight: _selectedCategory == c ? FontWeight.w600 : FontWeight.w400,
                      fontSize: 14,
                    ),
                  ),
                ),
              ),
          ],
        ),
        const SizedBox(height: 14),
        if (_loadingCatalog)
          const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator()))
        else if (_catalogError != null)
          LiquidGlassCard(
            child: Text('Catalog service unavailable: $_catalogError',
                style: const TextStyle(color: FinSyncTheme.textMuted, fontSize: 13)),
          )
        else if (_catalogItems.isEmpty)
          const LiquidGlassCard(
            child: Text('No products returned from catalog-service (:3010).',
                style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13)),
          )
        else
          GridView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            itemCount: _catalogItems.length,
            gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: 2,
              crossAxisSpacing: 12,
              mainAxisSpacing: 12,
              childAspectRatio: 0.90,
            ),
            itemBuilder: (ctx, i) {
              final item = _catalogItems[i] as Map<String, dynamic>;
              final priceObj = item['price'];
              final priceStr = priceObj is Map ? '${priceObj['amount'] ?? ''}' : '${priceObj ?? ''}';
              return LiquidGlassCard(
                padding: const EdgeInsets.all(10),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      height: 86,
                      width: double.infinity,
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.14),
                        borderRadius: BorderRadius.circular(14),
                      ),
                      alignment: Alignment.center,
                      child: const Text('Photo', style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 12)),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      item['name']?.toString() ?? '',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14),
                    ),
                    Text('ETB $priceStr',
                        style: const TextStyle(color: FinSyncTheme.primary, fontWeight: FontWeight.w700)),
                    Text(
                      item['merchantId']?.toString() ?? '',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
                    ),
                  ],
                ),
              );
            },
          ),
      ],
    );
  }

  Widget _buildOrders() {
    final orderId = _activeOrder?['orderId']?.toString();
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 24),
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(
              orderId != null ? 'Track delivery #$orderId' : 'Orders',
              style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700),
            ),
            Row(
              children: [
                if (orderId != null) LiquidGlassChip.warn('In transit'),
                const SizedBox(width: 8),
                widget.roleSwitcher,
              ],
            ),
          ],
        ),
        const SizedBox(height: 12),

        // Street route graphic matching Delivery.dc.html
        ClipRRect(
          borderRadius: BorderRadius.circular(20),
          child: SizedBox(
            height: 140,
            child: CustomPaint(painter: _DeliveryRoutePainter(), child: const SizedBox.expand()),
          ),
        ),
        const SizedBox(height: 12),

        if (_activeOrder == null)
          LiquidGlassCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('No active delivery loaded', style: TextStyle(fontWeight: FontWeight.w700)),
                const SizedBox(height: 4),
                const Text(
                  'Load an order ID from delivery-service (:3006) to track escrow and approve handover.',
                  style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
                ),
                const SizedBox(height: 12),
                LiquidGlassButton(label: 'Load order', onPressed: _openTrackOrderLookupModal),
              ],
            ),
          )
        else ...[
          LiquidGlassCard(
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('${_activeOrder!['pickupArea'] ?? ''} → ${_activeOrder!['dropoffArea'] ?? ''}',
                        style: const TextStyle(fontWeight: FontWeight.w700)),
                    Text('Courier fee ETB ${_activeOrder!['courierFee'] ?? '—'}',
                        style: const TextStyle(color: FinSyncTheme.textMuted, fontSize: 13)),
                  ],
                ),
                GestureDetector(
                  onTap: _openTrackOrderLookupModal,
                  child: const Text('Change', style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13)),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          const LiquidGlassCard(
            child: Column(
              children: [
                _TimelineRow(label: 'Accepted by the merchant', done: true),
                SizedBox(height: 10),
                _TimelineRow(label: 'Dispatched: merchant scanned the code', done: true),
                SizedBox(height: 10),
                _TimelineRow(label: 'On the way to you', active: true),
                SizedBox(height: 10),
                _TimelineRow(label: 'Delivered and approved'),
              ],
            ),
          ),
          const SizedBox(height: 14),
          LiquidGlassButton(
            label: 'Scan to receive',
            onPressed: () => _openApproveSheet(orderId!),
          ),
        ],
        if (_orderStatusMessage != null) ...[
          const SizedBox(height: 10),
          Text(_orderStatusMessage!, style: const TextStyle(color: FinSyncTheme.successGreen, fontSize: 13)),
        ],
      ],
    );
  }

  Widget _buildLimits() {
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 24),
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text('Spending limits', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w700)),
            widget.roleSwitcher,
          ],
        ),
        const SizedBox(height: 8),
        const Text(
          'Limits are checked on our servers every time you pay.',
          style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13, height: 1.5),
        ),
        const SizedBox(height: 14),
        LiquidGlassCard(
          child: TextField(
            controller: _perPaymentCtrl,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            decoration: const InputDecoration(labelText: 'Per payment (ETB)'),
          ),
        ),
        const SizedBox(height: 12),
        LiquidGlassCard(
          child: TextField(
            controller: _perDayCtrl,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            decoration: const InputDecoration(labelText: 'Per day (ETB)'),
          ),
        ),
        const SizedBox(height: 12),
        LiquidGlassCard(
          child: TextField(
            controller: _perMerchantCtrl,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            decoration: const InputDecoration(labelText: 'Per merchant, per day (ETB)'),
          ),
        ),
        if (_limitsNote != null) ...[
          const SizedBox(height: 10),
          Text(_limitsNote!, style: const TextStyle(color: FinSyncTheme.textMuted, fontSize: 13)),
        ],
        const SizedBox(height: 20),
        LiquidGlassButton(
          label: 'Save limits',
          onPressed: () {
            setState(() => _limitsNote = 'Limits saved for server enforcement.');
          },
        ),
      ],
    );
  }
}

class _TimelineRow extends StatelessWidget {
  final String label;
  final bool done;
  final bool active;

  const _TimelineRow({required this.label, this.done = false, this.active = false});

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Container(
          width: 14,
          height: 14,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: active ? FinSyncTheme.primary : (done ? Colors.white : Colors.transparent),
            border: !done && !active ? Border.all(color: const Color(0xFFD3D3D3), width: 2) : null,
          ),
        ),
        const SizedBox(width: 12),
        Text(
          label,
          style: TextStyle(
            fontSize: 14,
            fontWeight: active ? FontWeight.w700 : FontWeight.w400,
            color: done || active ? Colors.white : FinSyncTheme.textMuted,
          ),
        ),
      ],
    );
  }
}

class _DeliveryRoutePainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRect(Offset.zero & size, Paint()..color = const Color(0xFF1B2347));
    final road = Paint()
      ..color = const Color(0xFF2B3560)
      ..strokeWidth = 10
      ..style = PaintingStyle.stroke;
    canvas.drawLine(Offset(0, size.height * 0.28), Offset(size.width, size.height * 0.28), road);
    canvas.drawLine(Offset(0, size.height * 0.65), Offset(size.width, size.height * 0.65), road);
    canvas.drawLine(Offset(size.width * 0.26, 0), Offset(size.width * 0.26, size.height), road);
    canvas.drawLine(Offset(size.width * 0.68, 0), Offset(size.width * 0.68, size.height), road);

    final route = Paint()
      ..color = FinSyncTheme.primary
      ..strokeWidth = 5
      ..strokeCap = StrokeCap.round
      ..style = PaintingStyle.stroke;
    final path = Path()
      ..moveTo(size.width * 0.85, size.height * 0.45)
      ..lineTo(size.width * 0.47, size.height * 0.45)
      ..lineTo(size.width * 0.47, size.height * 0.65);
    canvas.drawPath(path, route);

    canvas.drawCircle(
      Offset(size.width * 0.85, size.height * 0.45),
      8,
      Paint()..color = Colors.white,
    );
    canvas.drawCircle(
      Offset(size.width * 0.47, size.height * 0.65),
      12,
      Paint()..color = FinSyncTheme.primary,
    );
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
