package com.finsync.common.domain;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;

class MoneyTest {

    @Test
    @DisplayName("AUD-PLAT-020: Eliminates JavaScript floating point rounding drift (0.1 + 0.2 == 0.30)")
    void testFloatingPointPrecision() {
        Money m1 = Money.of(0.10);
        Money m2 = Money.of(0.20);
        Money sum = m1.plus(m2);

        assertThat(sum).isEqualTo(Money.of("0.30"));
        assertThat(sum.getAmount()).isEqualTo(new BigDecimal("0.30"));
    }

    @Test
    @DisplayName("Arithmetic operations scale strictly to 2 decimal places")
    void testArithmeticScaling() {
        Money a = Money.of("150.25");
        Money b = Money.of("49.75");

        assertThat(a.plus(b)).isEqualTo(Money.of("200.00"));
        assertThat(a.minus(b)).isEqualTo(Money.of("100.50"));
        assertThat(b.multiply(3)).isEqualTo(Money.of("149.25"));
    }

    @Test
    @DisplayName("Zero, Positive and Negative assertions")
    void testPolarity() {
        assertThat(Money.ZERO.isZero()).isTrue();
        assertThat(Money.of("100.00").isPositive()).isTrue();
        assertThat(Money.of("-50.00").isNegative()).isTrue();
        assertThat(Money.of("100.00").negate()).isEqualTo(Money.of("-100.00"));
    }
}
