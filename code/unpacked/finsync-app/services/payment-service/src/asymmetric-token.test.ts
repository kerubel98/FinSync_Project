import test from "node:test";
import assert from "node:assert/strict";
import { AsymmetricQRTokenService, RedisNonceStore } from "./asymmetric-token-service";
import { InMemoryNonceStore } from "./qr-token";

test("AsymmetricQRTokenService - Signs with private key and verifies with public key", () => {
  const { privateKey, publicKey } = AsymmetricQRTokenService.generateECKeyPair();
  const issuer = new AsymmetricQRTokenService({ privateKey, publicKey }, new InMemoryNonceStore());
  
  // Payer client only has publicKey and nonce store
  const verifier = new AsymmetricQRTokenService({ publicKey }, new InMemoryNonceStore());

  const { token, expiresAt } = issuer.issuePaymentToken("pay-101", "merch-cbe", 120);
  assert.ok(token.length > 50);
  assert.ok(expiresAt > new Date());

  const result = verifier.validate(token);
  assert.equal(result.valid, true);
  if (result.valid) {
    assert.equal(result.payload.ref, "pay-101");
    assert.equal(result.payload.mid, "merch-cbe");
    assert.equal(result.payload.k, "PAYMENT");
  }
});

test("AsymmetricQRTokenService - Rejects tampered tokens and bad signatures", () => {
  const keys1 = AsymmetricQRTokenService.generateECKeyPair();
  const keys2 = AsymmetricQRTokenService.generateECKeyPair(); // different key pair

  const issuer = new AsymmetricQRTokenService(keys1, new InMemoryNonceStore());
  const verifierWrongKey = new AsymmetricQRTokenService({ publicKey: keys2.publicKey }, new InMemoryNonceStore());

  const { token } = issuer.issuePaymentToken("pay-102", "merch-1", 120);

  // Wrong key validation
  const wrongKeyRes = verifierWrongKey.validate(token);
  assert.equal(wrongKeyRes.valid, false);
  if (!wrongKeyRes.valid) assert.equal(wrongKeyRes.reason, "BAD_SIGNATURE");

  // Tampered payload
  const [body, sig] = token.split(".");
  const tamperedBody = Buffer.from(JSON.stringify({ k: "PAYMENT", ref: "tampered-id" })).toString("base64url");
  const tamperedRes = issuer.validate(`${tamperedBody}.${sig}`);
  assert.equal(tamperedRes.valid, false);
  if (!tamperedRes.valid) assert.equal(tamperedRes.reason, "BAD_SIGNATURE");
});

test("AsymmetricQRTokenService - Rejects replayed and expired tokens", () => {
  const { privateKey, publicKey } = AsymmetricQRTokenService.generateECKeyPair();
  const nonceStore = new RedisNonceStore();
  const svc = new AsymmetricQRTokenService({ privateKey, publicKey }, nonceStore);

  const { token } = svc.issuePaymentToken("pay-103", "merch-1", 60);

  // First use succeeds
  const firstUse = svc.validate(token);
  assert.equal(firstUse.valid, true);

  // Second use fails (Replay attack blocked!)
  const secondUse = svc.validate(token);
  assert.equal(secondUse.valid, false);
  if (!secondUse.valid) assert.equal(secondUse.reason, "REPLAYED");

  // Expired token
  const expiredToken = svc.issuePaymentToken("pay-104", "merch-1", 10, new Date(Date.now() - 20000)).token;
  const expiredRes = svc.validate(expiredToken);
  assert.equal(expiredRes.valid, false);
  if (!expiredRes.valid) assert.equal(expiredRes.reason, "EXPIRED");
});
