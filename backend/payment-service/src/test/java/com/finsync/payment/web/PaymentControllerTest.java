package com.finsync.payment.web;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.finsync.common.domain.Money;
import com.finsync.crypto.AsymmetricQRTokenService;
import com.finsync.payment.client.IWalletPaymentClient;
import com.finsync.payment.domain.*;
import com.finsync.payment.infrastructure.nonce.RedisNonceStore;
import com.finsync.payment.infrastructure.outbox.PostgresOutboxRepository;
import com.finsync.payment.infrastructure.persistence.PostgresPaymentRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.security.KeyPair;
import java.time.Instant;
import java.util.List;
import java.util.Set;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class PaymentControllerTest {

    private MockMvc mockMvc;
    private PostgresPaymentRepository repo;
    private RedisNonceStore nonceStore;
    private PostgresOutboxRepository outbox;
    private AsymmetricQRTokenService asymmetricQR;
    private ObjectMapper objectMapper;

    @BeforeEach
    void setUp() {
        repo = new PostgresPaymentRepository();
        nonceStore = new RedisNonceStore();
        outbox = new PostgresOutboxRepository();
        KeyPair keyPair = AsymmetricQRTokenService.generateKeyPair();
        asymmetricQR = new AsymmetricQRTokenService(keyPair);
        objectMapper = new ObjectMapper();

        // Seed merchant account and items
        repo.registerMerchantAccounts("merch-coffee-1", Set.of("acc-cbe-merch-1"));
        repo.registerInventoryItem("merch-coffee-1", "item-cappuccino", "Cappuccino", Money.of(60));

        PaymentController controller = new PaymentController(repo, asymmetricQR, nonceStore, outbox, null);
        mockMvc = MockMvcBuilders.standaloneSetup(controller).build();
    }

    @Test
    @DisplayName("Health endpoint returns UP with ASYMMETRIC_ECDSA")
    void testHealth() throws Exception {
        mockMvc.perform(get("/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"))
                .andExpect(jsonPath("$.signingMode").value("ASYMMETRIC_ECDSA"));
    }

    @Test
    @DisplayName("Public Key Distribution returns valid NIST P-256 SPKI PEM")
    void testPublicKeyEndpoint() throws Exception {
        mockMvc.perform(get("/api/v1/payments/public-key"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.algorithm").value("ES256"))
                .andExpect(jsonPath("$.curve").value("P-256"))
                .andExpect(jsonPath("$.publicKeyPem").exists());
    }

    @Test
    @DisplayName("Full Payment Flow: Create Cart -> Submit Approval -> Approve & Issue QR -> Pay via Wallet")
    void testFullPaymentFlow() throws Exception {
        // 1. Create Payment Request
        var createReq = new PaymentController.CreatePaymentDto(
                "merch-coffee-1",
                "acc-cbe-merch-1",
                "CART",
                new PaymentController.CreatePaymentDto.CreatedByDto("CASHIER", "cashier-1"),
                List.of(new PaymentController.CreatePaymentDto.ItemOrderDto("item-cappuccino", 2))
        );

        String createRes = mockMvc.perform(post("/api/v1/payments")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(createReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.paymentId").exists())
                .andExpect(jsonPath("$.status").value("DRAFT"))
                .andExpect(jsonPath("$.total").value(120.00))
                .andReturn().getResponse().getContentAsString();

        String paymentId = objectMapper.readTree(createRes).get("paymentId").asText();

        // 2. Submit Approval
        mockMvc.perform(post("/api/v1/payments/" + paymentId + "/submit-approval"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PENDING_APPROVAL"));

        // 3. Approve and Issue Asymmetric QR Token
        String approveRes = mockMvc.perform(post("/api/v1/payments/" + paymentId + "/approve")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"role\":\"MERCHANT\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ISSUED"))
                .andExpect(jsonPath("$.qr.token").exists())
                .andReturn().getResponse().getContentAsString();

        String qrToken = objectMapper.readTree(approveRes).get("qr").get("token").asText();

        // 4. Validate Token (Preview inspection)
        mockMvc.perform(post("/api/v1/payments/validate-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"token\":\"" + qrToken + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.valid").value(true));

        // 5. Pay via WALLET with valid Bearer token and Asymmetric QR Token (INV-4, Guard 1 & 2)
        var payReq = new PaymentController.PayDto(
                "user-payer-99",
                "bank-wallet-acc",
                qrToken,
                "WALLET",
                "nonce-pay-ref-001"
        );

        mockMvc.perform(post("/api/v1/payments/" + paymentId + "/pay")
                        .header("Authorization", "Bearer mock.valid.jwt")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(payReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PAID"))
                .andExpect(jsonPath("$.railRef").exists())
                .andExpect(jsonPath("$.newBalance").value(9880.00));

        // 6. Replay attempt with same QR token rejected (INV-4)
        mockMvc.perform(post("/api/v1/payments/" + paymentId + "/pay")
                        .header("Authorization", "Bearer mock.valid.jwt")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(payReq)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Invalid QR token: REPLAYED"));
    }
}
