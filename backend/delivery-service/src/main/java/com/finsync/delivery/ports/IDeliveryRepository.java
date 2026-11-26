package com.finsync.delivery.ports;

import com.finsync.delivery.domain.DeliveryOrder;
import java.util.Optional;

public interface IDeliveryRepository {
    void save(DeliveryOrder order);
    Optional<DeliveryOrder> findById(String orderId);
}
