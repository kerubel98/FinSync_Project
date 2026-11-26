package com.finsync.bankgateway.web;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.math.BigDecimal;
import java.util.List;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class BankGatewayControllerTest {

    private MockMvc mockMvc;
    private ObjectMapper objectMapper;

    @BeforeEach
    void setUp() {
        BankGatewayController controller = new BankGatewayController();
        mockMvc = MockMvcBuilders.standaloneSetup(controller).build();
        objectMapper = new ObjectMapper();
    }

    @Test
    @DisplayName("Health endpoint returns UP")
    void testHealth() throws Exception {
        mockMvc.perform(get("/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"))
                .andExpect(jsonPath("$.service").value("bank-gateway-service"));
    }

    @Test
    @DisplayName("NPG Card Tokenize & Pull Flow")
    void testNPGCardFlow() throws Exception {
        // Tokenize ATM Card
        var tokReq = new BankGatewayController.TokenizeRequest("1234567890123456", "123", "12/28");
        String tokRes = mockMvc.perform(post("/api/v1/npg/tokenize")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(tokReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.npgCardToken").exists())
                .andReturn().getResponse().getContentAsString();

        String token = objectMapper.readTree(tokRes).get("npgCardToken").asText();

        // Pull Funds via NPG Token
        var pullReq = new BankGatewayController.NPGPullRequest(token, new BigDecimal("500.00"), "idem-npg-001");
        mockMvc.perform(post("/api/v1/npg/pull")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(pullReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("OK"))
                .andExpect(jsonPath("$.pullRef").exists())
                .andExpect(jsonPath("$.amount").value(500.00));
    }

    @Test
    @DisplayName("IPS Connect & Pull Flow")
    void testIPSConnectAndPullFlow() throws Exception {
        var connReq = new BankGatewayController.IPSConnectRequest("user-1", "CBE", "mock.jwt.kyc");
        String connRes = mockMvc.perform(post("/api/v1/ips/connect")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(connReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sessionId").exists())
                .andReturn().getResponse().getContentAsString();

        org.assertj.core.api.Assertions.assertThat(objectMapper.readTree(connRes).get("redirectUrl").asText())
                .contains("sandbox.ethswitch.et");

        var pullReq = new BankGatewayController.IPSPullRequest("conn-token-valid", new BigDecimal("250.00"), "idem-ips-001");
        mockMvc.perform(post("/api/v1/ips/pull")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(pullReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PENDING"))
                .andExpect(jsonPath("$.pullRef").exists());
    }

    @Test
    @DisplayName("Bank Escrow Lock and Settle Split Flow")
    void testBankEscrowLockAndSplit() throws Exception {
        var lockReq = new BankGatewayController.LockRequest("acc-sender", new BigDecimal("1000.00"), null, "escrow-ref-1");
        String lockRes = mockMvc.perform(post("/api/v1/bank/lock")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(lockReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("LOCKED"))
                .andExpect(jsonPath("$.lockId").exists())
                .andReturn().getResponse().getContentAsString();

        String lockId = objectMapper.readTree(lockRes).get("lockId").asText();

        var splitReq = new BankGatewayController.SettleSplitRequest(
                lockId,
                List.of(
                        new BankGatewayController.SettleSplitRequest.SplitDto("acc-merchant", new BigDecimal("850.00"), "goods"),
                        new BankGatewayController.SettleSplitRequest.SplitDto("acc-courier", new BigDecimal("150.00"), "delivery")
                )
        );

        mockMvc.perform(post("/api/v1/bank/settle-split")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(splitReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ok").value(true))
                .andExpect(jsonPath("$.railRef").exists());
    }
}
