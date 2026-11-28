package com.finsync.catalog.web;

import com.finsync.catalog.domain.CatalogItem;
import com.finsync.catalog.domain.CatalogItemRequest;
import com.finsync.catalog.domain.ItemCategory;
import com.finsync.catalog.service.CatalogService;
import com.finsync.common.domain.Money;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class CatalogControllerTest {

    private MockMvc mockMvc;
    private CatalogService catalogService;

    @BeforeEach
    void setUp() {
        catalogService = new CatalogService();
        mockMvc = MockMvcBuilders.standaloneSetup(new CatalogController(catalogService)).build();
    }

    @Test
    void getItemPriceReturnsAuthoritativeAmountAndEtbCurrency() throws Exception {
        CatalogItem saved = catalogService.saveItem(new CatalogItemRequest(
                "merch-1",
                "Arabica Coffee",
                "Roasted beans",
                Money.of(450.00),
                ItemCategory.FOOD_GROCERY,
                10,
                null
        ));

        mockMvc.perform(get("/api/v1/catalog/items/{id}/price", saved.id())
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.itemId").value(saved.id()))
                .andExpect(jsonPath("$.price").value(450.0))
                .andExpect(jsonPath("$.currency").value("ETB"));
    }

    @Test
    void getItemPriceRejectsUnknownItem() throws Exception {
        mockMvc.perform(get("/api/v1/catalog/items/missing-item/price")
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").exists());
    }
}
