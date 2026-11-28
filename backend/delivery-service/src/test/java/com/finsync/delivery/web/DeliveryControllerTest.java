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

    @Test
    void testGetDeliveryOrderOmitsSensitiveTokens() throws Exception {
        var order = new com.finsync.delivery.domain.DeliveryOrder(
                "order-sec-1",
                "customer-1",
                "merchant-1",
                new com.finsync.delivery.domain.Place("Bole", "Store", "+251911000000"),
                new com.finsync.delivery.domain.Place("Kazanchis", "Home", "+251911999999"),
                new com.finsync.delivery.domain.GeoPoint(9.03, 38.74),
                new com.finsync.delivery.domain.Item("Watch", 0.5, ""),
                new com.finsync.delivery.domain.Fees(
                        com.finsync.common.domain.Money.of("200.00"),
                        com.finsync.common.domain.Money.of("30.00"),
                        com.finsync.common.domain.Money.of("10.00")
                ),
                100.0
        );
        given(repository.findById("order-sec-1")).willReturn(Optional.of(order));

        mockMvc.perform(get("/api/v1/deliveries/order-sec-1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pickupToken").doesNotExist())
                .andExpect(jsonPath("$.handoverToken").doesNotExist())
                .andExpect(jsonPath("$.pickupCodeIssued").value(false))
                .andExpect(jsonPath("$.handoverCodeIssued").value(false));
    }

    @Test
    void testLegacyPickupAndScanReturnGone() throws Exception {
        mockMvc.perform(post("/api/v1/deliveries/order-1/pickup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"providerId\":\"courier-1\"}"))
                .andExpect(status().isGone());

        mockMvc.perform(post("/api/v1/deliveries/order-1/scan")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"token\":\"t\",\"payerId\":\"c\",\"gps\":{\"lat\":9.0,\"lng\":38.7}}"))
                .andExpect(status().isGone());
    }

    @Test
    void testAcceptRejectsMismatchedActorHeader() throws Exception {
        var order = new com.finsync.delivery.domain.DeliveryOrder(
                "customer-1",
                "merchant-1",
                new com.finsync.delivery.domain.Fees(
                        com.finsync.common.domain.Money.of("200.00"),
                        com.finsync.common.domain.Money.of("30.00"),
                        com.finsync.common.domain.Money.of("10.00")
                ),
                new com.finsync.delivery.domain.GeoPoint(9.03, 38.74)
        );
        given(repository.findById("order-auth-1")).willReturn(Optional.of(order));

        mockMvc.perform(post("/api/v1/deliveries/order-auth-1/accept")
                        .header("X-Actor-Id", "attacker-id")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"by\":\"merchant-1\"}"))
                .andExpect(status().isForbidden());
    }
}
