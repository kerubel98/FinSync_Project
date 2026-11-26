import test from "node:test";
import assert from "node:assert/strict";
import { User } from "./user";
import { PostgresUserRepository } from "./postgres-user.repository";
import { KYCStatus, Role } from "./types";

test("PostgresUserRepository - Persists and retrieves user from PostgreSQL", async () => {
  const repo = new PostgresUserRepository();
  const uniqueSuffix = Date.now().toString().slice(-6);
  const nationalId = `ETH-NAT-${uniqueSuffix}`;
  const phone = `+25191${uniqueSuffix}`;

  try {
    const user = User.register(nationalId, phone, "kms-pepper-secret");
    user.addRole(Role.MERCHANT);
    user.kycStatus = KYCStatus.VERIFIED;

    // Save to PostgreSQL
    await repo.save(user);

    // Retrieve from PostgreSQL
    const fetched = await repo.findById(user.userId);
    assert.ok(fetched);
    assert.equal(fetched.userId, user.userId);
    assert.equal(fetched.phone, phone);
    assert.equal(fetched.kycStatus, KYCStatus.VERIFIED);
    assert.ok(fetched.roles.includes(Role.MERCHANT));

    // Update KYC status and verify update
    fetched.kycStatus = KYCStatus.REJECTED;
    await repo.save(fetched);

    const updated = await repo.findById(user.userId);
    assert.ok(updated);
    assert.equal(updated.kycStatus, KYCStatus.REJECTED);
  } finally {
    await repo.close();
  }
});
