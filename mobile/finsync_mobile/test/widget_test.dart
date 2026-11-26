import 'package:flutter_test/flutter_test.dart';
import 'package:finsync_mobile/main.dart';

void main() {
  testWidgets('FinSyncApp initializes and displays navigation items', (WidgetTester tester) async {
    await tester.pumpWidget(const FinSyncApp());
    await tester.pump();

    // Verify Brand title
    expect(find.text('FinSync'), findsOneWidget);
    expect(find.text('on EthSwitch'), findsOneWidget);

    // Verify navigation tabs
    expect(find.text('Payer'), findsOneWidget);
    expect(find.text('Cashier Till'), findsOneWidget);
    expect(find.text('Courier'), findsOneWidget);
    expect(find.text('Rails'), findsOneWidget);
  });
}
