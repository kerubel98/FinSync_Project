package com.finsync.delivery.web;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.finsync.delivery.domain.CodeService;
import com.finsync.delivery.domain.DeliveryQR;
import com.finsync.delivery.ports.IBalanceServiceClient;
import com.finsync.delivery.ports.IDeliveryRepository;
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
    private IBalanceServiceClient balanceServiceClient;

    @MockBean
    private CodeService codeService;

    @MockBean
    private DeliveryQR deliveryQR;

    @Test
    void testHealthEndpoint() throws Exception {
        mockMvc.perform(get("/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"))
                .andExpect(jsonPath("$.service").value("delivery-service"))
                .andExpect(jsonPath("$.version").value("2.1"));
    }

    @Test
    void testCreateDeliveryOrderWithAutoReserve() throws Exception {
        given(balanceServiceClient.reserve(any(), any(), any()))
                .willReturn(new IBalanceServiceClient.ReserveResult(true, "res-555", null));

        var req = new DeliveryController.CreateDeliveryRequest(
                "customer-1",
                null,
                "merchant-1",
                new DeliveryController.PlaceDto("Bole", "Store 1", "+251911111111"),
                new DeliveryController.PlaceDto("Kazanchis", "Apt 2", "+251911222222"),
                new DeliveryController.ItemDto("Shoes", 1.0, "img-url"),
                new DeliveryController.FeesPayload(BigDecimal.valueOf(200), BigDecimal.valueOf(30), BigDecimal.valueOf(10)),
                new DeliveryController.GeoPointPayload(9.03, 38.74),
                100.0,
                true
        );

        mockMvc.perform(post("/api/v1/deliveries/request")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("RESERVED"))
                .andExpect(jsonPath("$.reserveId").value("res-555"));
    }

    @Test
    void testGetDeliveryOrderNotFound() throws Exception {
        given(repository.findById("unknown")).willReturn(Optional.empty());

        mockMvc.perform(get("/api/v1/deliveries/unknown"))
                .andExpect(status().isNotFound());
    }
}
