package com.finsync.merchant.domain;

import java.util.List;

public interface IOwnershipLookup {
    record OwnedBusiness(String merchantId, String tin) {}
    List<OwnedBusiness> businessesOwnedBy(String userId);
    int countActiveCashierships(String userId);
}
