import 'package:flutter_test/flutter_test.dart';
import 'package:finsync_mobile/core/crypto/asymmetric_qr_verifier.dart';

void main() {
  group('AsymmetricQRVerifier (NIST P-256 / secp256r1 Offline Validation)', () {
    const publicKeyPem = '''-----BEGIN PUBLIC KEY-----
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE7+O3voPxZrF21OMb1GVWZs18Mmo9
ha/AYN199rRr6JP0Rgn+EZnJXE0oimVvBokTfVCxNGZ2wRy8Hc7LpRFCpQ==
-----END PUBLIC KEY-----''';

    const liveValidToken =
        'eyJrIjoiUEFZTUVOVCIsInJlZiI6ImUxMTU0MDRjLTYxYjQtNGRmYy05NzczLTBmMjMxNzM4NDViYyIsIm1pZCI6IjQ1NzcyMjU4LTBlNDEtNDhkOS1iOTlmLTk5NDE0ZDE3NmNhMiIsIm4iOiI1OWIxZTJlMGJmYTBhMDczNjBiOWI2NzFhOGRhMGQ1MyIsImlhdCI6MTc5NTU0OTk5MiwiZXhwIjoxNzk1NTUwMTcyfQ.MEQCIHNlwTxJW_n2xYbTLZWKsrdWiP5aI_w62bPwic5r4iWLAiBIZXIhM2nXEZL1Px2sEzyrBdIUCEWlirlLvZEMsni27g';

    test('Successfully verifies authentic live NIST P-256 token offline', () {
      final verifier = AsymmetricQRVerifier.fromPem(publicKeyPem);
      // Valid at epoch timestamp 1795550000 (between iat 1795549992 and exp 1795550172)
      final referenceTime = DateTime.fromMillisecondsSinceEpoch(1795550000 * 1000);
      final result = verifier.verifyToken(liveValidToken, now: referenceTime);

      expect(result.isValid, isTrue);
      expect(result.error, isNull);
      expect(result.payload, isNotNull);
      expect(result.payload!.kind, equals('PAYMENT'));
      expect(result.payload!.ref, equals('e115404c-61b4-4dfc-9773-0f23173845bc'));
      expect(result.payload!.merchantId, equals('45772258-0e41-48d9-b99f-99414d176ca2'));
    });

    test('Rejects tampered payload with invalid signature', () {
      final verifier = AsymmetricQRVerifier.fromPem(publicKeyPem);
      final parts = liveValidToken.split('.');

      // Tamper with payload by changing one character
      final tamperedPayload = 'A${parts[0].substring(1)}';
      final tamperedToken = '$tamperedPayload.${parts[1]}';

      final result = verifier.verifyToken(tamperedToken);
      expect(result.isValid, isFalse);
    });

    test('Rejects tampered signature bytes', () {
      final verifier = AsymmetricQRVerifier.fromPem(publicKeyPem);
      final parts = liveValidToken.split('.');

      // Alter signature bytes
      final tamperedSig = '${parts[1].substring(0, parts[1].length - 4)}AAAA';
      final tamperedToken = '${parts[0]}.$tamperedSig';

      final referenceTime = DateTime.fromMillisecondsSinceEpoch(1795550000 * 1000);
      final result = verifier.verifyToken(tamperedToken, now: referenceTime);
      expect(result.isValid, isFalse);
      expect(result.error, contains('verification failed'));
    });

    test('Rejects expired token', () {
      final verifier = AsymmetricQRVerifier.fromPem(publicKeyPem);
      // Test at time after token expiration (1795550172)
      final futureTime = DateTime.fromMillisecondsSinceEpoch(1795550200 * 1000);
      final result = verifier.verifyToken(liveValidToken, now: futureTime);

      expect(result.isValid, isFalse);
      expect(result.error, contains('Token expired'));
    });

    test('Rejects SPKI key with invalid ASN.1 curve OID (AUD-MOB-003)', () {
      // Malformed SPKI PEM (valid base64, not a valid secp256r1 SPKI)
      const badPem = '''-----BEGIN PUBLIC KEY-----
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQAA
-----END PUBLIC KEY-----''';
      expect(() => AsymmetricQRVerifier.fromPem(badPem), throwsA(anything));
    });
  });
}
