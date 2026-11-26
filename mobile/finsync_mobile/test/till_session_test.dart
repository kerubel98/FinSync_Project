import 'package:flutter_test/flutter_test.dart';

class TillSessionModel {
  final double openingFloat;
  double expectedCash;
  double totalDrops = 0.0;
  bool isOpen = false;

  TillSessionModel(this.openingFloat) : expectedCash = openingFloat {
    if (openingFloat < 0) throw ArgumentError('Opening float cannot be negative');
    isOpen = true;
  }

  void recordDrop(double amount) {
    if (!isOpen) throw StateError('Till is closed');
    if (amount <= 0) throw ArgumentError('Drop must be positive');
    if (amount > expectedCash) throw StateError('Cannot drop more than expected cash in till');
    expectedCash -= amount;
    totalDrops += amount;
  }

  Map<String, dynamic> close(double countedCash) {
    if (!isOpen) throw StateError('Till is already closed');
    isOpen = false;
    final variance = countedCash - expectedCash;
    final isBalanced = (variance.abs()) < 0.01;
    return {
      'status': isBalanced ? 'BALANCED' : 'DISCREPANCY',
      'variance': variance,
      'expectedCash': expectedCash,
      'countedCash': countedCash,
    };
  }
}

void main() {
  group('Cashier Separation & Till Session Reconciliation (INV-5)', () {
    test('Opens shift with required float', () {
      final session = TillSessionModel(500.0);
      expect(session.isOpen, isTrue);
      expect(session.expectedCash, equals(500.0));
      expect(session.totalDrops, equals(0.0));
    });

    test('Records cash drops and deducts from expected cash', () {
      final session = TillSessionModel(500.0);
      session.recordDrop(200.0);
      expect(session.expectedCash, equals(300.0));
      expect(session.totalDrops, equals(200.0));
    });

    test('Rejects cash drop exceeding till cash balance', () {
      final session = TillSessionModel(100.0);
      expect(() => session.recordDrop(200.0), throwsA(isA<StateError>()));
    });

    test('Closes with BALANCED status when counted matches expected', () {
      final session = TillSessionModel(500.0);
      session.recordDrop(150.0);
      final result = session.close(350.0);
      expect(result['status'], equals('BALANCED'));
      expect(result['variance'], equals(0.0));
      expect(session.isOpen, isFalse);
    });

    test('Closes with DISCREPANCY status when counted cash differs', () {
      final session = TillSessionModel(500.0);
      final result = session.close(480.0); // 20 ETB missing
      expect(result['status'], equals('DISCREPANCY'));
      expect(result['variance'], equals(-20.0));
    });
  });
}
