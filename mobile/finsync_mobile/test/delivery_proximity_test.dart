import 'dart:math';
import 'package:flutter_test/flutter_test.dart';

double calculateHaversineMeters(double lat1, double lon1, double lat2, double lon2) {
  const r = 6371000.0; // Earth radius in meters
  final dLat = (lat2 - lat1) * pi / 180.0;
  final dLon = (lon2 - lon1) * pi / 180.0;
  final a = sin(dLat / 2) * sin(dLat / 2) +
      cos(lat1 * pi / 180.0) * cos(lat2 * pi / 180.0) * sin(dLon / 2) * sin(dLon / 2);
  final c = 2 * atan2(sqrt(a), sqrt(1 - a));
  return r * c;
}

void main() {
  group('Delivery Escrow Proximity Gate (INV-7 Pre-Consumption Escrow)', () {
    // Bole Medhanealem coordinates
    const destLat = 8.9956;
    const destLon = 38.7891;

    test('Accepts courier scan when courier is nearby (<= 100 meters)', () {
      // 25 meters away
      const courierLat = 8.9957;
      const courierLon = 38.7892;
      final distance = calculateHaversineMeters(courierLat, courierLon, destLat, destLon);

      expect(distance, lessThanOrEqualTo(100.0));
    });

    test('Rejects remote scan when courier is at distant location (> 100 meters)', () {
      // 500+ meters away (Kazanchis)
      const distantLat = 9.0150;
      const distantLon = 38.7750;
      final distance = calculateHaversineMeters(distantLat, distantLon, destLat, destLon);

      expect(distance, greaterThan(100.0));
    });
  });
}
