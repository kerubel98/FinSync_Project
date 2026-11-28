package com.finsync.notification.web;

import com.finsync.notification.service.NotificationService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(NotificationController.class)
@Import(NotificationService.class)
class NotificationControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void healthCheckReturnsStatusUp() throws Exception {
        mockMvc.perform(get("/api/v1/notifications/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status", is("UP")))
                .andExpect(jsonPath("$.port", is(3009)))
                .andExpect(jsonPath("$.service", is("notification-service")));
    }

    @Test
    void sendNotificationCreatesNotificationRecord() throws Exception {
        String json = """
                {
                    "recipientId": "cust-101",
                    "channel": "PUSH",
                    "type": "PAYMENT",
                    "title": "Payment Received",
                    "body": "Your payment of 500 ETB has been processed successfully.",
                    "metadata": {"paymentId": "pay-999"}
                }
                """;

        mockMvc.perform(post("/api/v1/notifications/send")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.recipientId", is("cust-101")))
                .andExpect(jsonPath("$.type", is("PAYMENT")))
                .andExpect(jsonPath("$.title", is("Payment Received")));
    }

    @Test
    void deliveryAlertsAndUserHistoryWorkCorrectly() throws Exception {
        String dispatchJson = """
                {
                    "customerId": "cust-202",
                    "orderId": "order-777",
                    "courierName": "Abebe Tech"
                }
                """;

        mockMvc.perform(post("/api/v1/notifications/delivery/dispatch")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(dispatchJson))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.recipientId", is("cust-202")))
                .andExpect(jsonPath("$.type", is("DISPATCH")));

        mockMvc.perform(get("/api/v1/notifications/user/cust-202"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].type", is("DISPATCH")));
    }
}
