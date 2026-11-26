import 'dart:convert';

/// Represents the cryptographic payload embedded within a FinSync NIST P-256 QR token.
class TokenPayload {
  /// Token kind: 'PAYMENT' for one-time retail carts, 'ITEM' for reusable shelf tags.
  final String kind;

  /// Aggregate reference (paymentId or itemId).
  final String ref;

  /// Merchant UUID bound to the payment.
  final String merchantId;

  /// Single-use cryptographic nonce.
  final String nonce;

  /// Issued-at timestamp in epoch seconds.
  final int issuedAt;

  /// Expiry timestamp in epoch seconds.
  final int expiresAt;

  const TokenPayload({
    required this.kind,
    required this.ref,
    required this.merchantId,
    required this.nonce,
    required this.issuedAt,
    required this.expiresAt,
  });

  factory TokenPayload.fromJson(Map<String, dynamic> json) {
    return TokenPayload(
      kind: json['k'] as String? ?? '',
      ref: json['ref'] as String? ?? '',
      merchantId: json['mid'] as String? ?? '',
      nonce: json['n'] as String? ?? '',
      issuedAt: (json['iat'] as num?)?.toInt() ?? 0,
      expiresAt: (json['exp'] as num?)?.toInt() ?? 0,
    );
  }

  Map<String, dynamic> toJson() => {
        'k': kind,
        'ref': ref,
        'mid': merchantId,
        'n': nonce,
        'iat': issuedAt,
        'exp': expiresAt,
      };

  /// Validates whether the token is currently expired against the provided or current time.
  bool isExpired([DateTime? now]) {
    final currentEpoch = (now ?? DateTime.now()).millisecondsSinceEpoch ~/ 1000;
    return currentEpoch > expiresAt;
  }

  /// Verifies token has kind 'PAYMENT' and is not expired.
  bool get isValidPaymentToken => kind == 'PAYMENT' && !isExpired();
}
