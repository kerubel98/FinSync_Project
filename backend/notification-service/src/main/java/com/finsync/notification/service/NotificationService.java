package com.finsync.notification.service;

import com.finsync.notification.domain.*;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

@Service
public class NotificationService implements INotifier {

    private final Map<String, List<Notification>> userNotifications = new ConcurrentHashMap<>();

    @Override
    public Notification send(NotificationRequest request) {
        String id = "notif-" + UUID.randomUUID();
        Notification notification = new Notification(
                id,
                request.recipientId(),
                request.channel(),
                request.type(),
                request.title(),
                request.body(),
                request.metadata() != null ? request.metadata() : Map.of(),
                false,
                Instant.now()
        );

        userNotifications.computeIfAbsent(request.recipientId(), k -> new CopyOnWriteArrayList<>())
                .add(0, notification);

        return notification;
    }

    @Override
    public Notification sendDispatchAlert(String customerId, String orderId, String courierName) {
        NotificationRequest req = new NotificationRequest(
                customerId,
                NotificationChannel.PUSH,
                NotificationType.DISPATCH,
                "Order Dispatched",
                "Your order " + orderId + " has been picked up by courier " + (courierName != null ? courierName : "Courier") + " and is on its way!",
                Map.of("orderId", orderId, "eventType", "DISPATCH")
        );
        return send(req);
    }

    @Override
    public Notification sendHandoverAlert(String customerId, String orderId, double distanceMeters) {
        NotificationRequest req = new NotificationRequest(
                customerId,
                NotificationChannel.PUSH,
                NotificationType.HANDOVER,
                "Courier Arrived for Delivery",
                "Courier is within " + Math.round(distanceMeters) + "m of your delivery location. Please visually inspect goods and approve delivery.",
                Map.of("orderId", orderId, "eventType", "HANDOVER_STARTED", "distanceMeters", String.valueOf(distanceMeters))
        );
        return send(req);
    }

    @Override
    public List<Notification> getNotificationsForUser(String userId) {
        return Collections.unmodifiableList(
                userNotifications.getOrDefault(userId, List.of())
        );
    }
}
