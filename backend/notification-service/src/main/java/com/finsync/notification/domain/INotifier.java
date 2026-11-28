package com.finsync.notification.domain;

import java.util.List;

public interface INotifier {
    Notification send(NotificationRequest request);
    Notification sendDispatchAlert(String customerId, String orderId, String courierName);
    Notification sendHandoverAlert(String customerId, String orderId, double distanceMeters);
    List<Notification> getNotificationsForUser(String userId);
}
