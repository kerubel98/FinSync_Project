package com.finsync.delivery.infrastructure;

import com.finsync.delivery.domain.DeliveryOrder;
import com.finsync.delivery.ports.IDeliveryRepository;
import org.springframework.stereotype.Repository;

import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

@Repository
public class InMemoryDeliveryRepository implements IDeliveryRepository {
    private final Map<String, DeliveryOrder> store = new ConcurrentHashMap<>();

    @Override
    public void save(DeliveryOrder order) {
        store.put(order.getOrderId(), new DeliveryOrder(order));
    }

    @Override
    public Optional<DeliveryOrder> findById(String orderId) {
        DeliveryOrder found = store.get(orderId);
        return found != null ? Optional.of(new DeliveryOrder(found)) : Optional.empty();
    }
}
