package com.finsync.payment.domain;

import com.finsync.common.domain.Money;

import java.util.Optional;

public interface IPriceSource {
    record ItemPrice(String name, Money price) {}
    Optional<ItemPrice> lookup(String merchantId, String itemId);
}
