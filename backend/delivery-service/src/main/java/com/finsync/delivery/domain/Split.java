package com.finsync.delivery.domain;

import com.finsync.common.domain.Money;

public record Split(String recipientAccountId, Money amount, String purpose) {
}
