package com.finsync.tax.web;

import com.finsync.common.domain.Money;
import com.finsync.tax.domain.ITaxAuthority;
import com.finsync.tax.domain.SaleReport;
import com.finsync.tax.domain.TaxNotice;
import com.finsync.tax.domain.TinResult;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping
public class TaxGatewayController {

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final BigDecimal VAT_RATE = new BigDecimal("0.15"); // 15% standard Ethiopian VAT

    private final ITaxAuthority taxAuthority;

    public TaxGatewayController(ITaxAuthority taxAuthority) {
        this.taxAuthority = taxAuthority;
    }

    @GetMapping("/health")
    public Map<String, Object> health() {
        return Map.of("status", "UP", "service", "tax-gateway-service", "port", 3007);
    }

    public record VerifyTinRequest(String tin) {}

    @PostMapping("/api/v1/tax/tin/verify")
    public ResponseEntity<?> verifyTin(@RequestBody VerifyTinRequest request) {
        if (request.tin() == null || request.tin().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Missing TIN"));
        }

        TinResult result = taxAuthority.verifyTin(request.tin());
        // Auto-register sandbox mock TINs starting with TIN-
        if (!result.valid() && request.tin().startsWith("TIN-")) {
            return ResponseEntity.ok(Map.of(
                    "valid", true,
                    "tin", request.tin(),
                    "legalName", "Verified Ethiopian Enterprise (" + request.tin() + ")",
                    "registeredAt", Instant.now().toString()
            ));
        }

        return ResponseEntity.ok(result);
    }

    public record ReportSaleRequest(
            String merchantTin,
            String paymentId,
            BigDecimal amount,
            Integer itemCount
    ) {}

    @PostMapping("/api/v1/tax/sales")
    public ResponseEntity<?> reportSale(@RequestBody ReportSaleRequest request) {
        if (request.merchantTin() == null || request.paymentId() == null || request.amount() == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Missing required sale fields: merchantTin, paymentId, amount"));
        }

        Money saleAmount = Money.of(request.amount());
        int count = request.itemCount() != null ? request.itemCount() : 1;
        Instant now = Instant.now();

        SaleReport report = new SaleReport(request.merchantTin(), request.paymentId(), saleAmount, now, count);
        taxAuthority.reportSale(report);

        byte[] nonce = new byte[4];
        RANDOM.nextBytes(nonce);
        String fiscalReceiptNumber = "MOR-" + System.currentTimeMillis() + "-" + HexFormat.of().formatHex(nonce).toUpperCase();

        Money vatAmount = saleAmount.multiply(VAT_RATE);

        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of(
                "fiscalReceiptNumber", fiscalReceiptNumber,
                "status", "RECORDED",
                "merchantTin", request.merchantTin(),
                "paymentId", request.paymentId(),
                "amount", saleAmount.getAmount(),
                "vatAmount", vatAmount.getAmount(),
                "timestamp", now.toString()
        ));
    }

    @GetMapping("/api/v1/tax/notices/{tin}")
    public ResponseEntity<?> getNotices(@PathVariable("tin") String tin) {
        List<TaxNotice> notices = taxAuthority.fetchNotices(tin);
        return ResponseEntity.ok(Map.of(
                "tin", tin,
                "notices", notices
        ));
    }
}
