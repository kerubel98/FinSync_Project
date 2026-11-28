import 'package:flutter/material.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/finsync_theme.dart';
import '../../../core/theme/liquid_glass.dart';

/// Courier Escrow & Geofence Handover (aligned with Escrow.dc.html & Handover.dc.html).
class CourierScreen extends StatefulWidget {
  final ApiClient apiClient;

  const CourierScreen({super.key, required this.apiClient});

  @override
  State<CourierScreen> createState() => _CourierScreenState();
}

class _CourierScreenState extends State<CourierScreen> {
  final _deliveryIdController = TextEditingController();
  final _courierIdController = TextEditingController();
  final _tokenController = TextEditingController();
  final _latController = TextEditingController();
  final _lngController = TextEditingController();

  String _status = 'INV-7: Handover requires <= 100m GPS proximity & customer visual approval.';
  bool _isBusy = false;

  @override
  void dispose() {
    _deliveryIdController.dispose();
    _courierIdController.dispose();
    _tokenController.dispose();
    _latController.dispose();
    _lngController.dispose();
    super.dispose();
  }

  Future<void> _submitHandover() async {
    final lat = double.tryParse(_latController.text.trim());
    final lng = double.tryParse(_lngController.text.trim());
    if (lat == null || lng == null) {
      setState(() => _status = 'Enter valid GPS latitude and longitude.');
      return;
    }

    setState(() => _isBusy = true);
    try {
      final res = await widget.apiClient.startDeliveryHandover(
        orderId: _deliveryIdController.text.trim(),
        token: _tokenController.text.trim(),
        scannedBy: _courierIdController.text.trim().isEmpty
            ? 'COURIER'
            : _courierIdController.text.trim(),
        lat: lat,
        lng: lng,
      );
      setState(() {
        _status = 'Handover started (${res['status']}). Awaiting customer visual approval.';
      });
    } catch (e) {
      setState(() => _status = 'Handover blocked: $e');
    } finally {
      if (mounted) setState(() => _isBusy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
      children: [
        LiquidGlassCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text(
                    'Courier Escrow Handover',
                    style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                  ),
                  LiquidGlassChip.ok('INV-7 <= 100m'),
                ],
              ),
              const SizedBox(height: 6),
              const Text(
                'Funds remain locked in balance-service until GPS proximity and customer visual inspection approval.',
                style: TextStyle(color: FinSyncTheme.textMuted, fontSize: 12),
              ),
              const SizedBox(height: 14),
              TextField(
                controller: _deliveryIdController,
                decoration: const InputDecoration(labelText: 'Delivery Order ID'),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _courierIdController,
                decoration: const InputDecoration(labelText: 'Courier / Actor ID'),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _tokenController,
                decoration: const InputDecoration(labelText: 'Handover QR Token'),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _latController,
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                      decoration: const InputDecoration(labelText: 'GPS Latitude'),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: TextField(
                      controller: _lngController,
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                      decoration: const InputDecoration(labelText: 'GPS Longitude'),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              LiquidGlassButton(
                label: 'Verify Proximity & Start Handover',
                icon: Icons.location_on_outlined,
                onPressed: _isBusy ? null : _submitHandover,
              ),
              const SizedBox(height: 12),
              Text(
                _status,
                style: const TextStyle(color: FinSyncTheme.textMuted, fontSize: 13),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
