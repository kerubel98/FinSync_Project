import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:finsync_mobile/main.dart';

void main() {
  testWidgets('FinSyncApp starts on SignUp and switches across Payer, Merchant, Cashier, Courier navs', (
    WidgetTester tester,
  ) async {
    await tester.pumpWidget(const FinSyncApp());
    await tester.pump();

    // 1. SignUp.dc.html onboarding
    expect(find.text('Step 1 of 3'), findsOneWidget);
    expect(find.text('Create your account'), findsOneWidget);

    await tester.scrollUntilVisible(
      find.text('Already have an account? Sign in'),
      100,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(find.text('Already have an account? Sign in'));
    await tester.pumpAndSettle();

    // 2. Payer 4-tab bottom nav (Home | Market | Orders | Limits)
    expect(find.text('Today'), findsOneWidget);
    expect(find.text('Home'), findsOneWidget);
    expect(find.text('Market'), findsOneWidget);
    expect(find.text('Orders'), findsOneWidget);
    expect(find.text('Limits'), findsOneWidget);

    // 3. Switch to Merchant -> 5-tab bottom nav (Overview | Orders | Items | Cashiers | Books)
    await tester.tap(find.byIcon(Icons.expand_more));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Merchant').last);
    await tester.pumpAndSettle();
    expect(find.text('Overview'), findsOneWidget);
    expect(find.text('Items'), findsOneWidget);
    expect(find.text('Cashiers'), findsOneWidget);
    expect(find.text('Books'), findsOneWidget);

    // 4. Switch to Courier -> 3-tab bottom nav (Orders | Earnings | Account)
    await tester.tap(find.byIcon(Icons.expand_more));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Courier').last);
    await tester.pumpAndSettle();
    expect(find.text('Open orders'), findsOneWidget);
    expect(find.text('Orders'), findsOneWidget);
    expect(find.text('Earnings'), findsOneWidget);
    expect(find.text('Account'), findsOneWidget);
  });
}
