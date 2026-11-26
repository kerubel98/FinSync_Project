package com.finsync.delivery.web;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.finsync.common.domain.Money;
import com.finsync.delivery.domain.*;
import com.finsync.delivery.ports.IDeliveryRepository;
import com.finsync.delivery.ports.IEscrowGatewayClient;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;
import java.util.Optional;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.given;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(DeliveryController.class)
class DeliveryControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockBean
    private IDeliveryRepository repository;

    @MockBean
    private IEscrowGatewayClient escrowClient;

    @MockBean
    private DeliveryQR deliveryQR;

    @Test
    void testHealthEndpoint() throws Exception {
        mockMvc.perform(get("/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"))
                .andExpect(jsonPath("$.service").value("delivery-service"));
    }

    @Test
    void testCreateDeliveryOrder() throws Exception {
        given(escrowClient.lockFunds(any(), any(), any(), any()))
                .willReturn(IEscrowGatewayClient.LockResult.locked("lock-999"));

        var req = new DeliveryController.CreateDeliveryRequest(
                "user-payer",
                "merch-1",
                new DeliveryController.FeesPayload(BigDecimal.valueOf(200), BigDecimal.valueOf(30), BigDecimal.valueOf(10)),
                new DeliveryController.GeoPointPayload(9.03, 38.74),
                100.0
        );

        mockMvc.perform(post("/api/v1/deliveries")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("FUNDS_LOCKED"))
                .andExpect(jsonPath("$.lockId").value("lock-999"));
    }

    @Test
    void testGetDeliveryOrderNotFound() throws Exception {
        given(repository.findById("unknown")).willReturn(Optional.empty());

        mockMvc.perform(get("/api/v1/deliveries/unknown"))
                .andExpect(status().isNotFound());
    }
}
