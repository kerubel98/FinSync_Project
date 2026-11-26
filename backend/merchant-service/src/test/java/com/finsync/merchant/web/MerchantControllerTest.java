package com.finsync.merchant.web;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.finsync.merchant.domain.MerchantKind;
import com.finsync.merchant.infrastructure.PostgresMerchantRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.math.BigDecimal;
import java.util.List;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class MerchantControllerTest {

    private MockMvc mockMvc;
    private PostgresMerchantRepository repo;
    private ObjectMapper objectMapper;

    @BeforeEach
    void setUp() {
        repo = new PostgresMerchantRepository();
        MerchantController controller = new MerchantController(repo);
        mockMvc = MockMvcBuilders.standaloneSetup(controller).build();
        objectMapper = new ObjectMapper();
    }

    @Test
    @DisplayName("Health endpoint returns UP")
    void testHealth() throws Exception {
        mockMvc.perform(get("/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"))
                .andExpect(jsonPath("$.service").value("merchant-service"));
    }

    @Test
    @DisplayName("Merchant Registration, Inventory Upsert, and Lookup Lifecycle")
    void testMerchantAndInventoryFlow() throws Exception {
        // 1. Register Merchant
        var regReq = new MerchantController.RegisterMerchantRequest(
                "user-100",
                "TIN-555666",
                "PHYSICAL",
                List.of(new MerchantController.RegisterMerchantRequest.AccountDto("acc-1", "AWASH", "****5678"))
        );

        String merchantRes = mockMvc.perform(post("/api/v1/merchants")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(regReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.merchantId").exists())
                .andExpect(jsonPath("$.authStatus").value("AUTHORIZED"))
                .andReturn().getResponse().getContentAsString();

        String merchantId = objectMapper.readTree(merchantRes).get("merchantId").asText();

        // 2. Fetch Merchant Profile
        mockMvc.perform(get("/api/v1/merchants/" + merchantId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.canSell").value(true));

        // 3. Upsert Inventory Item (IPriceSource)
        var itemReq = new MerchantController.InventoryItemRequest("item-mach-01", "Macchiato", new BigDecimal("45.00"), 100);
        mockMvc.perform(post("/api/v1/merchants/" + merchantId + "/inventory")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(itemReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.itemId").value("item-mach-01"))
                .andExpect(jsonPath("$.price").value(45.00));

        // 4. Lookup Inventory Item
        mockMvc.perform(get("/api/v1/merchants/" + merchantId + "/inventory/item-mach-01"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Macchiato"))
                .andExpect(jsonPath("$.price").value(45.00));
    }

    @Test
    @DisplayName("Till Session Full Flow via Web API: Open, Cash Sale, QR Sale, Close")
    void testTillSessionWebLifecycle() throws Exception {
        // Register Merchant
        var regReq = new MerchantController.RegisterMerchantRequest("user-200", "TIN-777", "PHYSICAL", List.of());
        String mRes = mockMvc.perform(post("/api/v1/merchants")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(regReq)))
                .andReturn().getResponse().getContentAsString();
        String merchantId = objectMapper.readTree(mRes).get("merchantId").asText();

        // Onboard Cashier
        var cashierReq = new MerchantController.OnboardCashierRequest("user-cashier-1");
        String cRes = mockMvc.perform(post("/api/v1/merchants/" + merchantId + "/cashiers")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(cashierReq)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        String cashierId = objectMapper.readTree(cRes).get("cashierId").asText();

        // Open Till
        var openReq = new MerchantController.OpenTillRequest(cashierId, "REG-01", new BigDecimal("150.00"));
        String tillRes = mockMvc.perform(post("/api/v1/merchants/" + merchantId + "/tills/open")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(openReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("OPEN"))
                .andExpect(jsonPath("$.expectedCash").value(150.00))
                .andReturn().getResponse().getContentAsString();
        String sessionId = objectMapper.readTree(tillRes).get("sessionId").asText();

        // Record Cash Sale (35.00)
        var cashTxReq = new MerchantController.TillTransactionRequest("CASH_SALE", new BigDecimal("35.00"), "RCPT-10", null, null);
        mockMvc.perform(post("/api/v1/merchants/" + merchantId + "/tills/" + sessionId + "/transactions")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(cashTxReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.session.expectedCash").value(185.00));

        // Record QR Sale (65.00)
        var qrTxReq = new MerchantController.TillTransactionRequest("QR_SALE", new BigDecimal("65.00"), null, "PAY-QR-100", null);
        mockMvc.perform(post("/api/v1/merchants/" + merchantId + "/tills/" + sessionId + "/transactions")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(qrTxReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.session.qrSales").value(65.00))
                .andExpect(jsonPath("$.session.expectedCash").value(185.00)); // physical cash unchanged

        // Close Till (185.00) -> BALANCED
        var closeReq = new MerchantController.CloseTillRequest(sessionId, null, null, new BigDecimal("185.00"), "Reconciled ok");
        mockMvc.perform(post("/api/v1/merchants/" + merchantId + "/tills/close")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(closeReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("BALANCED"))
                .andExpect(jsonPath("$.cashVariance").value(0.00));
    }
}
