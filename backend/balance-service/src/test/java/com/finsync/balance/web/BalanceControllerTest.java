package com.finsync.balance.web;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.finsync.balance.domain.IBalanceRail;
import com.finsync.balance.infra.InMemoryBalanceRail;
import com.finsync.balance.service.BalanceService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;
import java.util.List;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(BalanceController.class)
class BalanceControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Configuration
    static class TestConfig {
        @Bean
        public IBalanceRail balanceRail() {
            return new InMemoryBalanceRail();
        }

        @Bean
        public BalanceService balanceService(IBalanceRail rail) {
            return new BalanceService(rail);
        }

        @Bean
        public BalanceController balanceController(BalanceService service) {
            return new BalanceController(service);
        }
    }

    @Test
    @DisplayName("Health endpoint returns UP")
    void testHealth() throws Exception {
        mockMvc.perform(get("/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"));
    }

    @Test
    @DisplayName("Full Balance Web Lifecycle: TopUp, Account Query, Reserve, and Settle")
    void testWebLifecycle() throws Exception {
        var topUpReq = new BalanceController.TopUpRequest("user-99", "acc-cbe-1", "BANK-REF-99", new BigDecimal("1000.00"));
        mockMvc.perform(post("/api/v1/balance/topup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(topUpReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("LOCKED"))
                .andExpect(jsonPath("$.lockId").exists());

        mockMvc.perform(get("/api/v1/balance/accounts/user-99"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.userId").value("user-99"))
                .andExpect(jsonPath("$.total").value(1000.00))
                .andExpect(jsonPath("$.available").value(1000.00));

        var reserveReq = new BalanceController.ReserveRequest("user-99", "order-101", new BigDecimal("350.00"));
        String resStr = mockMvc.perform(post("/api/v1/balance/reserve")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(reserveReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("HELD"))
                .andExpect(jsonPath("$.amount").value(350.00))
                .andReturn().getResponse().getContentAsString();

        String reserveId = objectMapper.readTree(resStr).get("reserveId").asText();

        var settleReq = new BalanceController.SettleReserveRequest("user-99", List.of(
                new BalanceController.SplitDto("merch-1", new BigDecimal("300.00"), "item"),
                new BalanceController.SplitDto("courier-1", new BigDecimal("50.00"), "courier")
        ));
        mockMvc.perform(post("/api/v1/balance/reserves/" + reserveId + "/settle")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(settleReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ok").value(true));

        mockMvc.perform(get("/api/v1/balance/accounts/user-99"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(650.00))
                .andExpect(jsonPath("$.reserved").value(0.00))
                .andExpect(jsonPath("$.available").value(650.00));
    }
}
