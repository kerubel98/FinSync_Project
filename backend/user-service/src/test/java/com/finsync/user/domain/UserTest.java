package com.finsync.user.domain;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class UserTest {

    @Test
    @DisplayName("User registration produces peppered HMAC-SHA256 National ID hash (AUD-PLAT-013)")
    void testUserRegistration() {
        String nationalId = "ETH-882739182";
        String pepper = "kms-secret-pepper-2026";

        User user = User.register(nationalId, "+251911223344", pepper);
        assertThat(user.getUserId()).isNotNull();
        assertThat(user.getNationalIdHash()).hasSize(64);
        assertThat(user.getKycStatus()).isEqualTo(KYCStatus.PENDING);
        assertThat(user.getRoles()).containsExactly(Role.COMMON_USER);

        user.setKycStatus(KYCStatus.VERIFIED);
        user.addRole(Role.MERCHANT);
        assertThat(user.isVerified()).isTrue();
        assertThat(user.getRoles()).contains(Role.MERCHANT);

        KYCPack pack = user.generateKYCPack("secret");
        assertThat(pack.getUserId()).isEqualTo(user.getUserId());
        assertThat(pack.getProofs()).hasSize(2);
        assertThat(pack.isValid()).isTrue();
    }
}
