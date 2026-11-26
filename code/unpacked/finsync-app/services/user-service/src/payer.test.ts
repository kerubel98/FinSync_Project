import test from "node:test";
import assert from "node:assert/strict";
import { LinkedBankAccount, BankApproval } from "./linked-bank-account";
import { PaymentLimit } from "./payment-limit";
import { User } from "./user";
import { KYCStatus } from "./types";

test("account number is masked and account is unusable until the bank approves", () => {
  const a = new LinkedBankAccount("u1", "CBE", "ref-1", "1000123456789");
  assert.equal(a.maskedNumber.endsWith("6789"), true);
  assert.equal(a.maskedNumber.includes("1000123"), false);
  assert.equal(a.isUsable(), false);
  a.approve();
  assert.equal(a.status, BankApproval.APPROVED);
  assert.equal(a.isUsable(), true);
});
test("revoked account cannot be re-approved", () => {
  const a = new LinkedBankAccount("u1", "CBE", "ref-1", "1000123456789");
  a.approve(); a.revoke();
  assert.equal(a.isUsable(), false);
  assert.throws(() => a.approve());
});
test("payment limits: per payment, per day, per merchant", () => {
  const l = new PaymentLimit("u1", 1000, 2000, 1500);
  assert.equal(l.check(500, 0, 0).ok, true);
  assert.equal(l.check(1200, 0, 0).ok, false);
  assert.equal(l.check(900, 1500, 0).ok, false);
  assert.equal(l.check(900, 0, 800).ok, false);
});
test("National ID is hashed and KYC pack needs verification", () => {
  const u = User.register("ETH-1", "+251911000000");
  assert.equal(JSON.stringify(u).includes("ETH-1"), false);
  assert.throws(() => u.generateKYCPack("s"));
  u.kycStatus = KYCStatus.VERIFIED;
  assert.ok(u.generateKYCPack("s").isValid());

  // Test peppered registration
  const uPeppered1 = User.register("ETH-1", "+251911000001", "kms-secret-pepper-key");
  const uPeppered2 = User.register("ETH-1", "+251911000002", "different-pepper-key");
  assert.notEqual(u.idHash, uPeppered1.idHash);
  assert.notEqual(uPeppered1.idHash, uPeppered2.idHash);
});
