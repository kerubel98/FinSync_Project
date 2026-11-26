package com.finsync.ledger.web;

import com.finsync.ledger.application.JournalService;
import com.finsync.ledger.infrastructure.InMemoryJournalRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(LedgerController.class)
class LedgerControllerTest {

    @TestConfiguration
    static class Config {
        @Bean
        JournalService journalService() {
            return new JournalService(new InMemoryJournalRepository());
        }
    }

    @Autowired
    private MockMvc mockMvc;

    @Test
    void healthAndPostingLifecycle() throws Exception {
        mockMvc.perform(get("/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"))
                .andExpect(jsonPath("$.service").value("ledger-service-java"));

        MvcResult jRes = mockMvc.perform(post("/api/v1/ledger/journals")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"ownerId\":\"cashier-9\",\"ownerType\":\"CASHIER\"}"))
                .andExpect(status().isOk())
                .andReturn();

        String body = jRes.getResponse().getContentAsString();
        String journalId = body.replaceAll(".*\"journalId\":\"([^\"]+)\".*", "$1");

        // Balanced posting succeeds
        mockMvc.perform(post("/api/v1/ledger/postings")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"journalId\":\"" + journalId + "\",\"ref\":\"ref-1\",\"idempotencyKey\":\"k-1\"," +
                                "\"lines\":[{\"account\":\"RECEIVABLE\",\"debit\":120.50},{\"account\":\"SALES\",\"credit\":120.50}]}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.success").value(true));

        // Balance is 120.50 (not 241.00)
        mockMvc.perform(get("/api/v1/ledger/journals/" + journalId + "/balances/RECEIVABLE"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.balance").value(120.5));

        // Unbalanced posting returns 400
        mockMvc.perform(post("/api/v1/ledger/postings")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"journalId\":\"" + journalId + "\",\"ref\":\"ref-bad\"," +
                                "\"lines\":[{\"account\":\"RECEIVABLE\",\"debit\":100.00},{\"account\":\"SALES\",\"credit\":50.00}]}"))
                .andExpect(status().isBadRequest());
    }
}
