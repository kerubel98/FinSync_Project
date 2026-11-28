import 'package:flutter/material.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/finsync_theme.dart';
import '../../../core/theme/liquid_glass.dart';

/// Faithful 1:1 implementation of SignUp.dc.html -> Kyc.dc.html -> ConnectBank.dc.html.
class OnboardingFlow extends StatefulWidget {
  final ApiClient apiClient;
  final void Function({
    required String userId,
    required String fullName,
    required String bankName,
    required String bankAccountId,
  }) onCompleted;

  const OnboardingFlow({
    super.key,
    required this.apiClient,
    required this.onCompleted,
  });

  @override
  State<OnboardingFlow> createState() => _OnboardingFlowState();
}

class _OnboardingFlowState extends State<OnboardingFlow> {
  int _step = 0; // 0: SignUp, 1: KYC, 2: ConnectBank

  // Step 1: SignUp.dc.html
  final _nameCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  final _nationalIdCtrl = TextEditingController();
  final _pinCtrl = TextEditingController();
  String _registeredUserId = '';
  bool _busy = false;
  String? _error;

  // Step 2: Kyc.dc.html
  bool _frontCaptured = false;
  bool _backCaptured = false;
  bool _selfieCaptured = false;

  // Step 3: ConnectBank.dc.html
  static const _banks = [
    'Commercial Bank of Ethiopia',
    'Dashen Bank',
    'Awash Bank',
    'Bank of Abyssinia',
  ];
  int _selectedBankIndex = 0;
  final _accountNumberCtrl = TextEditingController();
  String? _pendingBankRequest;

  @override
  void dispose() {
    _nameCtrl.dispose();
    _phoneCtrl.dispose();
    _nationalIdCtrl.dispose();
    _pinCtrl.dispose();
    _accountNumberCtrl.dispose();
    super.dispose();
  }

  Future<void> _submitSignUp() async {
    final name = _nameCtrl.text.trim();
    final phone = _phoneCtrl.text.trim();
    final nationalId = _nationalIdCtrl.text.trim();
    final pin = _pinCtrl.text.trim();
    if (name.isEmpty || phone.isEmpty || nationalId.isEmpty || pin.length < 4) {
      setState(() => _error = 'Please fill in your name, phone, National ID, and PIN.');
      return;
    }

    setState(() {
      _busy = true;
      _error = null;
    });

    try {
      final res = await widget.apiClient.registerUser(
        fullName: name,
        phone: phone,
        nationalId: nationalId,
      );
      _registeredUserId = res['userId']?.toString() ?? res['id']?.toString() ?? phone;
    } catch (_) {
      // Allow continuing to KYC with the user's entered identifier if user-service is offline
      _registeredUserId = phone;
    } finally {
      if (mounted) {
        setState(() {
          _busy = false;
          _step = 1;
        });
      }
    }
  }

  void _captureNextKyc() {
    setState(() {
      if (!_frontCaptured) {
        _frontCaptured = true;
      } else if (!_backCaptured) {
        _backCaptured = true;
      } else if (!_selfieCaptured) {
        _selfieCaptured = true;
      } else {
        _step = 2;
      }
    });
  }

  void _requestBankConnection() {
    final acc = _accountNumberCtrl.text.trim();
    if (acc.isEmpty) {
      setState(() => _error = 'Enter your bank account number.');
      return;
    }
    final bankName = _banks[_selectedBankIndex];
    final suffix = acc.length >= 4 ? acc.substring(acc.length - 4) : acc;
    setState(() {
      _error = null;
      _pendingBankRequest = '$bankName •••• $suffix';
    });
    widget.onCompleted(
      userId: _registeredUserId.isNotEmpty ? _registeredUserId : _phoneCtrl.text.trim(),
      fullName: _nameCtrl.text.trim(),
      bankName: bankName,
      bankAccountId: acc,
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.transparent,
      body: SafeArea(
        child: switch (_step) {
          0 => _buildSignUp(),
          1 => _buildKyc(),
          _ => _buildConnectBank(),
        },
      ),
    );
  }

  Widget _buildSignUp() {
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 48, 20, 24),
      children: [
        const Text('Step 1 of 3', style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13)),
        const SizedBox(height: 4),
        const Text('Create your account', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w700)),
        const SizedBox(height: 6),
        const Text(
          'One account for payments, shops and delivery.',
          style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 14, height: 1.45),
        ),
        const SizedBox(height: 16),
        const Text('Full name, as on your ID', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
        const SizedBox(height: 6),
        TextField(controller: _nameCtrl, decoration: const InputDecoration(hintText: 'Full name')),
        const SizedBox(height: 12),
        const Text('Phone number', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
        const SizedBox(height: 6),
        TextField(
          controller: _phoneCtrl,
          keyboardType: TextInputType.phone,
          decoration: const InputDecoration(hintText: '+251 9XX XXX XXX'),
        ),
        const SizedBox(height: 12),
        const Text('National ID number', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
        const SizedBox(height: 6),
        TextField(controller: _nationalIdCtrl, decoration: const InputDecoration(hintText: 'National ID')),
        const SizedBox(height: 12),
        const Text('Create a PIN', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
        const SizedBox(height: 6),
        TextField(
          controller: _pinCtrl,
          obscureText: true,
          keyboardType: TextInputType.number,
          decoration: const InputDecoration(hintText: '6 digits'),
        ),
        const SizedBox(height: 14),
        const LiquidGlassCard(
          padding: EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Your ID stays private', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              SizedBox(height: 2),
              Text(
                'It is stored as a one-way hash, never as plain text.',
                style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
              ),
            ],
          ),
        ),
        if (_error != null) ...[
          const SizedBox(height: 10),
          Text(_error!, style: const TextStyle(color: FinSyncTheme.errorRed, fontSize: 13)),
        ],
        const SizedBox(height: 24),
        LiquidGlassButton(
          label: 'Continue',
          onPressed: _busy ? null : _submitSignUp,
        ),
        const SizedBox(height: 12),
        Center(
          child: GestureDetector(
            onTap: () => widget.onCompleted(
              userId: _phoneCtrl.text.trim(),
              fullName: _nameCtrl.text.trim(),
              bankName: '',
              bankAccountId: '',
            ),
            child: const Text(
              'Already have an account? Sign in',
              style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildKyc() {
    final allDone = _frontCaptured && _backCaptured && _selfieCaptured;
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 48, 20, 24),
      children: [
        const Text('Step 2 of 3', style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13)),
        const SizedBox(height: 4),
        const Text('Verify your identity', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w700)),
        const SizedBox(height: 6),
        const Text(
          'We check your ID once so you can connect banks and pay safely.',
          style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 14, height: 1.45),
        ),
        const SizedBox(height: 14),
        LiquidGlassCard(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
          child: Column(
            children: [
              _KycRow(title: 'National ID, front', subtitle: 'Photo of the card', captured: _frontCaptured),
              Divider(color: Colors.white.withValues(alpha: 0.16), height: 1),
              _KycRow(title: 'National ID, back', subtitle: 'Photo of the card', captured: _backCaptured),
              Divider(color: Colors.white.withValues(alpha: 0.16), height: 1),
              _KycRow(title: 'Selfie check', subtitle: 'Matched with your ID photo', captured: _selfieCaptured),
            ],
          ),
        ),
        const SizedBox(height: 14),
        const LiquidGlassCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Tips', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              SizedBox(height: 4),
              Text(
                'Use good light, avoid glare, and keep all four corners of the card in view.',
                style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13, height: 1.45),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        const Text(
          'We will notify you when the review is done. If something needs fixing, we will tell you what.',
          style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
        ),
        const SizedBox(height: 28),
        LiquidGlassButton(
          label: allDone ? 'Continue to Connect Bank' : 'Take ID photo',
          onPressed: _captureNextKyc,
        ),
        const SizedBox(height: 12),
        Center(
          child: GestureDetector(
            onTap: () => setState(() => _step = 2),
            child: const Text('Do this later', style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13)),
          ),
        ),
      ],
    );
  }

  Widget _buildConnectBank() {
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 48, 20, 24),
      children: [
        const Text('Connect a bank', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w700)),
        const SizedBox(height: 6),
        const Text(
          'Your bank must approve each account before you can pay from it.',
          style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 14, height: 1.45),
        ),
        const SizedBox(height: 14),
        for (int i = 0; i < _banks.length; i++) ...[
          LiquidGlassCard(
            selected: i == _selectedBankIndex,
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 13),
            onTap: () => setState(() => _selectedBankIndex = i),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(_banks[i], style: const TextStyle(fontWeight: FontWeight.w700)),
                if (i == _selectedBankIndex)
                  const Text('Selected', style: TextStyle(color: FinSyncTheme.primary, fontWeight: FontWeight.w700))
                else if (i == _banks.length - 1)
                  const Text('More banks', style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13)),
              ],
            ),
          ),
          const SizedBox(height: 10),
        ],
        const SizedBox(height: 4),
        const Text('Account number', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
        const SizedBox(height: 6),
        TextField(
          controller: _accountNumberCtrl,
          decoration: const InputDecoration(hintText: 'Enter your account number'),
        ),
        const SizedBox(height: 8),
        const Text(
          'Your bank will ask you to approve. FinSync never keeps your full account number.',
          style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
        ),
        if (_pendingBankRequest != null) ...[
          const SizedBox(height: 12),
          LiquidGlassCard(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(_pendingBankRequest!, style: const TextStyle(fontWeight: FontWeight.w700)),
                    const Text('Request sent', style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 13)),
                  ],
                ),
                LiquidGlassChip.warn('Waiting for bank'),
              ],
            ),
          ),
        ],
        if (_error != null) ...[
          const SizedBox(height: 10),
          Text(_error!, style: const TextStyle(color: FinSyncTheme.errorRed, fontSize: 13)),
        ],
        const SizedBox(height: 20),
        LiquidGlassButton(
          label: 'Request connection',
          onPressed: _requestBankConnection,
        ),
      ],
    );
  }
}

class _KycRow extends StatelessWidget {
  final String title;
  final String subtitle;
  final bool captured;

  const _KycRow({required this.title, required this.subtitle, required this.captured});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 14),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
              Text(subtitle, style: const TextStyle(color: FinSyncTheme.textMuted, fontSize: 13)),
            ],
          ),
          captured ? LiquidGlassChip.ok('Captured') : LiquidGlassChip.warn('Needed'),
        ],
      ),
    );
  }
}
