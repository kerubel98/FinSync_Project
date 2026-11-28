package com.finsync.notification.web;

import com.finsync.notification.domain.*;
import com.finsync.notification.service.NotificationService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/notifications")
public class NotificationController {

    private final NotificationService notificationService;

    public NotificationController(NotificationService notificationService) {
        this.notificationService = notificationService;
    }

    @GetMapping("/health")
    public ResponseEntity<Map<String, Object>> health() {
        return ResponseEntity.ok(Map.of(
                "service", "notification-service",
                "status", "UP",
                "port", 3009,
                "version", "2.1"
        ));
    }

    @PostMapping("/send")
    public ResponseEntity<Notification> sendNotification(@Valid @RequestBody NotificationRequest request) {
        Notification sent = notificationService.send(request);
        return ResponseEntity.ok(sent);
    }

    @PostMapping("/delivery/dispatch")
    public ResponseEntity<Notification> sendDispatchAlert(@RequestBody Map<String, String> body) {
        String customerId = body.get("customerId");
        String orderId = body.get("orderId");
        String courierName = body.getOrDefault("courierName", "Courier");

        if (customerId == null || orderId == null) {
            return ResponseEntity.badRequest().build();
        }

        Notification alert = notificationService.sendDispatchAlert(customerId, orderId, courierName);
        return ResponseEntity.ok(alert);
    }

    @PostMapping("/delivery/handover")
    public ResponseEntity<Notification> sendHandoverAlert(@RequestBody Map<String, Object> body) {
        String customerId = (String) body.get("customerId");
        String orderId = (String) body.get("orderId");
        Number distance = (Number) body.getOrDefault("distanceMeters", 50.0);

        if (customerId == null || orderId == null) {
            return ResponseEntity.badRequest().build();
        }

        Notification alert = notificationService.sendHandoverAlert(customerId, orderId, distance.doubleValue());
        return ResponseEntity.ok(alert);
    }

    @GetMapping("/user/{userId}")
    public ResponseEntity<List<Notification>> getUserNotifications(@PathVariable String userId) {
        List<Notification> notifications = notificationService.getNotificationsForUser(userId);
        return ResponseEntity.ok(notifications);
    }
}
