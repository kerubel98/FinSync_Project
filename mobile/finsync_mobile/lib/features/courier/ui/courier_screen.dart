import 'dart:math';
import 'package:flutter/material.dart';
import 'package:finsync_mobile/core/network/api_client.dart';
import 'package:finsync_mobile/core/theme/finsync_theme.dart';

class CourierScreen extends StatefulWidget {
  final ApiClient apiClient;

  const CourierScreen({super.key, required this.apiClient});

  @override
  State<CourierScreen> createState() => _CourierScreenState();
}

class _CourierScreenState extends State<CourierScreen> {
  // Destination: Bole Medhanealem, Addis Ababa
  final double _destLat = 8.9956;
  final double _destLon = 38.7891;

  // Courier Current Location (simulated)
  double _currentLat = 8.9954;
  double _currentLon = 38.7890;

  final String _orderId = 'del-order-8819';
  final String _handoverCode = 'CODE-9941';
  final String _payerId = 'user-payer-1';

  String? _statusMessage;
  bool _isSuccess = false;
  bool _isLoading = false;

  /// Haversine GPS distance formula in meters
  double _calculateDistanceMeters(double lat1, double lon1, double lat2, double lon2) {
    const r = 6371000; // Earth radius in meters
    final dLat = (lat2 - lat1) * pi / 180;
    final dLon = (lon2 - lon1) * pi / 180;
    final a = sin(dLat / 2) * sin(dLat / 2) +
        cos(lat1 * pi / 180) * cos(lat2 * pi / 180) * sin(dLon / 2) * sin(dLon / 2);
    final c = 2 * atan2(sqrt(a), sqrt(1 - a));
    return r * c;
  }

  Future<void> _verifyAndScanHandover() async {
    final distance = _calculateDistanceMeters(_currentLat, _currentLon, _destLat, _destLon);

    // Pre-Consumption Escrow INV-7: Proximity <= 100 meters
    if (distance > 100) {
      setState(() {
        _isSuccess = false;
        _statusMessage =
            'PROXIMITY GATE BLOCKED (INV-7): Courier is ${distance.toStringAsFixed(1)}m away (> 100m limit). Handover code CANNOT be burned remotely!';
      });
      return;
    }

    setState(() => _isLoading = true);
    try {
      final res = await widget.apiClient.scanDeliveryHandover(
        orderId: _orderId,
        token: _handoverCode,
        payerId: _payerId,
        lat: _currentLat,
        lon: _currentLon,
      );
      setState(() {
        _isLoading = false;
        _isSuccess = true;
        _statusMessage =
            'PROXIMITY VERIFIED (${distance.toStringAsFixed(1)}m <= 100m)! Server status: ${res['status']}';
      });
    } catch (e) {
      setState(() {
        _isLoading = false;
        _isSuccess = false;
        _statusMessage = 'Delivery handover scan rejected by backend: $e';
      });
    }
  }

  void _simulateRemoteLocation() {
    setState(() {
      // 500 meters away (Kazanchis)
      _currentLat = 9.0150;
      _currentLon = 38.7750;
      _statusMessage = 'Simulated remote courier position (Kazanchis - 500m away).';
      _isSuccess = false;
    });
  }

  void _simulateNearbyLocation() {
    setState(() {
      // 25 meters away
      _currentLat = 8.9957;
      _currentLon = 38.7892;
      _statusMessage = 'Simulated arrival at customer door (25m away).';
      _isSuccess = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    final distance = _calculateDistanceMeters(_currentLat, _currentLon, _destLat, _destLon);
    final isWithinRange = distance <= 100;

    return SingleChildScrollView(
      padding: const EdgeInsets.all(16.0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16.0),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Pre-Consumption Escrow Verification (INV-7)',
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: FinSyncTheme.accentCyan),
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    'Delivery handover codes are burned strictly after mobile GPS confirms courier is <= 100m from destination.',
                    style: TextStyle(fontSize: 12, color: FinSyncTheme.textMuted),
                  ),
                  const Divider(color: FinSyncTheme.cardBorder, height: 24),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text('Delivery Order Ref:'),
                      Text(_orderId, style: const TextStyle(fontWeight: FontWeight.bold)),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text('Destination GPS:'),
                      Text('$_destLat, $_destLon', style: const TextStyle(fontFamily: 'monospace')),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text('Courier GPS:'),
                      Text('${_currentLat.toStringAsFixed(4)}, ${_currentLon.toStringAsFixed(4)}',
                          style: const TextStyle(fontFamily: 'monospace')),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text('GPS Distance to Customer:'),
                      Text(
                        '${distance.toStringAsFixed(1)} meters',
                        style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.bold,
                          color: isWithinRange ? FinSyncTheme.successGreen : FinSyncTheme.errorRed,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              Expanded(
                child: OutlinedButton(
                  onPressed: _simulateRemoteLocation,
                  child: const Text('Simulate Distant (>100m)'),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: OutlinedButton(
                  onPressed: _simulateNearbyLocation,
                  child: const Text('Simulate Arrival (<=100m)'),
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          ElevatedButton.icon(
            onPressed: _verifyAndScanHandover,
            icon: const Icon(Icons.qr_code_scanner),
            style: ElevatedButton.styleFrom(
              backgroundColor: isWithinRange ? FinSyncTheme.successGreen : FinSyncTheme.primary,
              padding: const EdgeInsets.symmetric(vertical: 16),
            ),
            label: const Text('Scan Customer Handover Code (Settle Escrow)'),
          ),
          if (_statusMessage != null) ...[
            const SizedBox(height: 16),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: _isSuccess ? Colors.green.withOpacity(0.15) : Colors.red.withOpacity(0.15),
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: _isSuccess ? FinSyncTheme.successGreen : FinSyncTheme.errorRed),
              ),
              child: Text(
                _statusMessage!,
                style: TextStyle(color: _isSuccess ? Colors.greenAccent : Colors.redAccent),
              ),
            ),
          ],
        ],
      ),
    );
  }
}
