package com.finsync.user.domain;

import com.finsync.crypto.NationalIdHasher;

import java.time.Instant;
import java.util.*;

/**
 * User Aggregate Root (SRP): identity, KYC status, and roles.
 * AUD-PLAT-013: National ID is hashed immediately with a secret pepper (HMAC-SHA256).
 */
public class User {

    private final String userId;
    private final String nationalIdHash;
    private String phone;
    private final Set<Role> roles;
    private KYCStatus kycStatus;

    public User(String userId, String nationalIdHash, String phone, Set<Role> roles, KYCStatus kycStatus) {
        this.userId = userId != null ? userId : UUID.randomUUID().toString();
        this.nationalIdHash = Objects.requireNonNull(nationalIdHash, "nationalIdHash must not be null");
        this.phone = Objects.requireNonNull(phone, "phone must not be null");
        this.roles = new HashSet<>(roles != null ? roles : Set.of(Role.COMMON_USER));
        this.kycStatus = kycStatus != null ? kycStatus : KYCStatus.PENDING;
    }

    public static User register(String nationalId, String phone, String pepper) {
        String hash = NationalIdHasher.hash(nationalId, pepper);
        return new User(UUID.randomUUID().toString(), hash, phone, Set.of(Role.COMMON_USER), KYCStatus.PENDING);
    }

    public String getUserId() {
        return userId;
    }

    public String getNationalIdHash() {
        return nationalIdHash;
    }

    public String getPhone() {
        return phone;
    }

    public void setPhone(String phone) {
        this.phone = Objects.requireNonNull(phone, "phone must not be null");
    }

    public Set<Role> getRoles() {
        return Collections.unmodifiableSet(roles);
    }

    public void addRole(Role role) {
        this.roles.add(role);
    }

    public KYCStatus getKycStatus() {
        return kycStatus;
    }

    public void setKycStatus(KYCStatus kycStatus) {
        this.kycStatus = kycStatus;
    }

    public boolean isVerified() {
        return this.kycStatus == KYCStatus.VERIFIED;
    }

    public KYCPack generateKYCPack(String signingSecret) {
        if (this.kycStatus != KYCStatus.VERIFIED) {
            throw new IllegalStateException("Cannot generate KYCPack: kycStatus is " + this.kycStatus);
        }
        Instant now = Instant.now();
        List<ZKProof> proofs = new ArrayList<>();
        proofs.add(new ZKProof(ProofType.VERIFIED_HUMAN, "zk-proof-human", now.toString()));
        if (this.roles.contains(Role.MERCHANT)) {
            proofs.add(new ZKProof(ProofType.VERIFIED_MERCHANT, "zk-proof-merchant", now.toString()));
        }
        String signature = "mock-jwt-sig-" + this.userId;
        return new KYCPack(this.userId, proofs, signature, now);
    }
}
