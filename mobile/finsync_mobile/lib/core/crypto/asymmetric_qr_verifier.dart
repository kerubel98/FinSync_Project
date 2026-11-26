import 'dart:convert';
import 'dart:typed_data';
import 'package:pointycastle/asn1.dart';
import 'package:pointycastle/digests/sha256.dart';
import 'package:pointycastle/ecc/api.dart';
import 'package:pointycastle/ecc/curves/secp256r1.dart';
import 'package:pointycastle/signers/ecdsa_signer.dart';
import 'package:pointycastle/api.dart';
import 'token_payload.dart';

class VerificationResult {
  final bool isValid;
  final String? error;
  final TokenPayload? payload;

  const VerificationResult({
    required this.isValid,
    this.error,
    this.payload,
  });

  factory VerificationResult.success(TokenPayload payload) =>
      VerificationResult(isValid: true, payload: payload);

  factory VerificationResult.failure(String error, [TokenPayload? payload]) =>
      VerificationResult(isValid: false, error: error, payload: payload);
}

/// Offline NIST P-256 (secp256r1) ECDSA QR Token Verifier.
/// Enables offline verification on mobile devices without switch roundtrips.
class AsymmetricQRVerifier {
  final ECPublicKey publicKey;
  final ECDomainParameters domainParams;

  AsymmetricQRVerifier(this.publicKey)
      : domainParams = ECCurve_secp256r1();

  /// Creates a verifier from an SPKI PEM public key string.
  factory AsymmetricQRVerifier.fromPem(String pem) {
    final clean = pem
        .replaceAll('-----BEGIN PUBLIC KEY-----', '')
        .replaceAll('-----END PUBLIC KEY-----', '')
        .replaceAll('\r', '')
        .replaceAll('\n', '')
        .trim();
    final bytes = base64.decode(clean);
    return AsymmetricQRVerifier.fromSpkiBytes(bytes);
  }

  /// Extracts the uncompressed NIST P-256 ECPoint from SPKI ASN.1 bytes,
  /// validating the EC public key and secp256r1 (1.2.840.10045.3.1.7) OIDs (AUD-MOB-003).
  factory AsymmetricQRVerifier.fromSpkiBytes(Uint8List spkiBytes) {
    final domain = ECCurve_secp256r1();
    final parser = ASN1Parser(spkiBytes);
    final spkiSeq = parser.nextObject() as ASN1Sequence;
    if (spkiSeq.elements == null || spkiSeq.elements!.length < 2) {
      throw ArgumentError('Invalid SPKI ASN.1 sequence');
    }

    final algSeq = spkiSeq.elements![0] as ASN1Sequence;
    if (algSeq.elements == null || algSeq.elements!.length < 2) {
      throw ArgumentError('Invalid SPKI AlgorithmIdentifier');
    }
    final keyAlgOid = (algSeq.elements![0] as ASN1ObjectIdentifier).objectIdentifierAsString;
    final curveOid = (algSeq.elements![1] as ASN1ObjectIdentifier).objectIdentifierAsString;
    if (keyAlgOid != '1.2.840.10045.2.1' || curveOid != '1.2.840.10045.3.1.7') {
      throw ArgumentError('Unsupported key algorithm/curve OID: $keyAlgOid / $curveOid (expected secp256r1)');
    }

    final bitString = spkiSeq.elements![1] as ASN1BitString;
    final pointBytes = Uint8List.fromList(bitString.stringValues!);
    final point = domain.curve.decodePoint(pointBytes);
    if (point == null) {
      throw ArgumentError('Failed to decode EC point on secp256r1 curve');
    }

    final pubKey = ECPublicKey(point, domain);
    return AsymmetricQRVerifier(pubKey);
  }

  /// Normalizes base64url padding
  static Uint8List _decodeBase64Url(String input) {
    var normalized = input.replaceAll('-', '+').replaceAll('_', '/');
    while (normalized.length % 4 != 0) {
      normalized += '=';
    }
    return base64.decode(normalized);
  }

  /// Verifies an asymmetric QR token string (`payloadBase64.signatureBase64`).
  VerificationResult verifyToken(String token, {DateTime? now}) {
    final parts = token.split('.');
    if (parts.length != 2) {
      return VerificationResult.failure('Malformed token: expected payload.signature');
    }

    final payloadStr = parts[0];
    final signatureStr = parts[1];

    // 1. Decode Payload
    TokenPayload payload;
    try {
      final payloadBytes = _decodeBase64Url(payloadStr);
      final jsonMap = jsonDecode(utf8.decode(payloadBytes)) as Map<String, dynamic>;
      payload = TokenPayload.fromJson(jsonMap);
    } catch (e) {
      return VerificationResult.failure('Invalid payload encoding: $e');
    }

    // 2. Validate Token Kind
    if (payload.kind != 'PAYMENT') {
      return VerificationResult.failure('Invalid token kind: ${payload.kind}', payload);
    }

    // 3. Validate Expiration
    if (payload.isExpired(now)) {
      return VerificationResult.failure('Token expired at ${payload.expiresAt}', payload);
    }

    // 4. Cryptographic ECDSA Signature Verification over SHA-256
    try {
      final sigBytes = _decodeBase64Url(signatureStr);
      final asn1Parser = ASN1Parser(sigBytes);
      final seq = asn1Parser.nextObject() as ASN1Sequence;
      final rObj = seq.elements![0] as ASN1Integer;
      final sObj = seq.elements![1] as ASN1Integer;

      final ecSignature = ECSignature(rObj.integer!, sObj.integer!);
      final signer = ECDSASigner(SHA256Digest(), null);
      signer.init(false, PublicKeyParameter(publicKey));

      final dataBytes = Uint8List.fromList(utf8.encode(payloadStr));
      final isValid = signer.verifySignature(dataBytes, ecSignature);

      if (!isValid) {
        return VerificationResult.failure('ECDSA signature verification failed (tampered token)', payload);
      }

      return VerificationResult.success(payload);
    } catch (e) {
      return VerificationResult.failure('Cryptographic verification error: $e', payload);
    }
  }
}
