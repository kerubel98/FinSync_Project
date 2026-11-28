package com.finsync.catalog.web;

import com.finsync.catalog.domain.*;
import com.finsync.catalog.service.CatalogService;
import com.finsync.common.domain.Money;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/catalog")
public class CatalogController {

    private final CatalogService catalogService;

    public CatalogController(CatalogService catalogService) {
        this.catalogService = catalogService;
    }

    @GetMapping("/health")
    public ResponseEntity<Map<String, Object>> health() {
        return ResponseEntity.ok(Map.of(
                "service", "catalog-service",
                "status", "UP",
                "port", 3010,
                "version", "2.1",
                "invariantEnforced", "INV-3 Authority of Price"
        ));
    }

    @GetMapping("/items/{id}")
    public ResponseEntity<CatalogItem> getItem(@PathVariable String id) {
        return catalogService.getItem(id)
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }

    @GetMapping("/items/{id}/price")
    public ResponseEntity<Map<String, Object>> getItemPrice(@PathVariable String id) {
        try {
            Money price = catalogService.getItemPrice(id);
            return ResponseEntity.ok(Map.of(
                    "itemId", id,
                    "price", price.getAmount(),
                    "currency", "ETB"
            ));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @GetMapping("/merchant/{merchantId}")
    public ResponseEntity<List<CatalogItem>> getMerchantItems(@PathVariable String merchantId) {
        return ResponseEntity.ok(catalogService.getMerchantItems(merchantId));
    }

    @GetMapping("/search")
    public ResponseEntity<List<CatalogItem>> search(
            @RequestParam(required = false) String query,
            @RequestParam(required = false) ItemCategory category) {
        return ResponseEntity.ok(catalogService.search(query, category));
    }

    @PostMapping("/items")
    public ResponseEntity<CatalogItem> createItem(@Valid @RequestBody CatalogItemRequest request) {
        CatalogItem created = catalogService.saveItem(request);
        return ResponseEntity.ok(created);
    }
}
