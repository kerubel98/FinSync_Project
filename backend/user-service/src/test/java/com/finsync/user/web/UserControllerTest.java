package com.finsync.user.web;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.finsync.user.domain.ConnectedAccount;
import com.finsync.user.domain.LinkedBankAccount;
import com.finsync.user.domain.User;
import com.finsync.user.infrastructure.PostgresPullRepository;
import com.finsync.user.infrastructure.PostgresUserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.math.BigDecimal;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class UserControllerTest {

    private MockMvc mockMvc;
    private PostgresUserRepository userRepo;
    private PostgresPullRepository pullRepo;
    private ObjectMapper objectMapper;

    @BeforeEach
    void setUp() {
        userRepo = new PostgresUserRepository();
        pullRepo = new PostgresPullRepository();
        UserController controller = new UserController(userRepo, pullRepo, null, "test-pepper", "test-enc-secret");
        mockMvc = MockMvcBuilders.standaloneSetup(controller).build();
        objectMapper = new ObjectMapper();
    }

    @Test
    @DisplayName("Health endpoint returns UP")
    void testHealth() throws Exception {
        mockMvc.perform(get("/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"))
                .andExpect(jsonPath("$.service").value("user-service"));
    }

    @Test
    @DisplayName("User Registration and Profile Flow")
    void testUserRegistrationFlow() throws Exception {
        var regReq = new UserController.RegisterUserRequest("ETH-991827364", "+251911002233");
        String res = mockMvc.perform(post("/api/v1/users")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(regReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.userId").exists())
                .andExpect(jsonPath("$.kycStatus").value("VERIFIED"))
                .andReturn().getResponse().getContentAsString();

        String userId = objectMapper.readTree(res).get("userId").asText();

        mockMvc.perform(get("/api/v1/users/" + userId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.userId").value(userId))
                .andExpect(jsonPath("$.phone").value("+251911002233"));
    }

    @Test
    @DisplayName("NPG Card Pull Flow credits payer wallet")
    void testNPGCardPull() throws Exception {
        User user = User.register("ETH-111", "+251922334455", "pepper");
        userRepo.save(user);

        var pullReq = new UserController.NPGCardPullRequest("1234567890123456", "123", "12/28", new BigDecimal("300.00"), "idem-npg-user-1");
        mockMvc.perform(post("/api/v1/users/" + user.getUserId() + "/pull/npg")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(pullReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("SUCCEEDED"))
                .andExpect(jsonPath("$.pullRef").exists())
                .andExpect(jsonPath("$.amount").value(300.00));
    }

    @Test
    @DisplayName("IPS Digital Connect and Pull Flow")
    void testIPSDigitalConnectAndPull() throws Exception {
        User user = User.register("ETH-222", "+251933445566", "pepper");
        userRepo.save(user);

        LinkedBankAccount acc = new LinkedBankAccount("link-acc-1", user.getUserId(), "CBE", "****3322", true);
        userRepo.saveLinkedAccount(acc);

        // Initiate connect
        var initReq = new UserController.InitiateConnectRequest(acc.getAccountId());
        String initRes = mockMvc.perform(post("/api/v1/users/" + user.getUserId() + "/connect/initiate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(initReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sessionId").exists())
                .andReturn().getResponse().getContentAsString();

        String sessionId = objectMapper.readTree(initRes).get("sessionId").asText();

        // Bank Callback
        var cbReq = new UserController.ConnectCallbackRequest(sessionId, "bank-conn-token-authorized", "AUTHORIZED");
        mockMvc.perform(post("/api/v1/users/connect/callback")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(cbReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("AUTHORIZED"));

        // Digital Pull
        var pullReq = new UserController.IPSDigitalPullRequest(acc.getAccountId(), new BigDecimal("450.00"), "idem-ips-user-1");
        mockMvc.perform(post("/api/v1/users/" + user.getUserId() + "/pull/ips")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(pullReq)))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.status").value("PENDING"))
                .andExpect(jsonPath("$.pullRef").exists());
    }
}
