package com.finsync.tax.web;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.finsync.common.domain.Money;
import com.finsync.tax.domain.ITaxAuthority;
import com.finsync.tax.domain.TaxNotice;
import com.finsync.tax.domain.TinResult;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;
import java.util.List;

import static org.mockito.BDDMockito.given;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(TaxGatewayController.class)
class TaxGatewayControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockBean
    private ITaxAuthority taxAuthority;

    @Test
    void testHealth() throws Exception {
        mockMvc.perform(get("/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"))
                .andExpect(jsonPath("$.service").value("tax-gateway-service"));
    }

    @Test
    void testVerifyTin() throws Exception {
        given(taxAuthority.verifyTin("TIN-12345"))
                .willReturn(TinResult.valid("Addis Traders PLC"));

        mockMvc.perform(post("/api/v1/tax/tin/verify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new TaxGatewayController.VerifyTinRequest("TIN-12345"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.valid").value(true))
                .andExpect(jsonPath("$.legalName").value("Addis Traders PLC"));
    }

    @Test
    void testReportSaleFiscalReceipt() throws Exception {
        var req = new TaxGatewayController.ReportSaleRequest(
                "TIN-12345",
                "payment-999",
                BigDecimal.valueOf(100.00),
                1
        );

        mockMvc.perform(post("/api/v1/tax/sales")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("RECORDED"))
                .andExpect(jsonPath("$.amount").value(100.00))
                .andExpect(jsonPath("$.vatAmount").value(15.00))
                .andExpect(jsonPath("$.fiscalReceiptNumber").isNotEmpty());
    }

    @Test
    void testGetTaxNotices() throws Exception {
        given(taxAuthority.fetchNotices("TIN-12345"))
                .willReturn(List.of(new TaxNotice("TIN-12345", "2026-Q4", Money.of("150.00"), "Q4 Settlement Due")));

        mockMvc.perform(get("/api/v1/tax/notices/TIN-12345"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tin").value("TIN-12345"))
                .andExpect(jsonPath("$.notices[0].period").value("2026-Q4"))
                .andExpect(jsonPath("$.notices[0].amountDue").value(150.00));
    }
}
