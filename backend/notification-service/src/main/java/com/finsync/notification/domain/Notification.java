package com.finsync.notification.domain;

import java.time.Instant;
import java.util.Map;

public record Notification(
        String id,
        String recipientId,
        NotificationChannel channel,
        NotificationType type,
        String title,
        String body,
        Map<String, String> metadata,
        boolean read,
        Instant createdAt
) {}
