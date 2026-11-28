package com.finsync.notification.domain;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.util.Map;

public record NotificationRequest(
        @NotBlank(message = "recipientId is required") String recipientId,
        @NotNull(message = "channel is required") NotificationChannel channel,
        @NotNull(message = "type is required") NotificationType type,
        @NotBlank(message = "title is required") String title,
        @NotBlank(message = "body is required") String body,
        Map<String, String> metadata
) {}
