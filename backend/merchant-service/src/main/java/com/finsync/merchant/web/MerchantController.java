package com.finsync.merchant.web;

import com.finsync.common.domain.Money;
import com.finsync.merchant.domain.*;
import com.finsync.merchant.infrastructure.PostgresMerchantRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.*;

@RestController
public class MerchantController {

    private final PostgresMerchantRepository repo;
    private final CashierEligibility eligibility;

    @Autowired
    public MerchantController(PostgresMerchantRepository repo) {
        this.repo = repo;
        this.eligibility = new CashierEligibility(repo);
    }

    @GetMapping("/health")
    public ResponseEntity<Map<String, Object>> health() {
        return ResponseEntity.ok(Map.of("status", "UP", "service", "merchant-service", "port", 3004));
    }

    // 1. Register Merchant
    public record RegisterMerchantRequest(String ownerUserId, String tin, String kind, List<AccountDto> accounts) {
        public record AccountDto(String accountId, String bankCode, String maskedNumber) {}
    }

    @PostMapping("/api/v1/merchants")
    public ResponseEntity<?> registerMerchant(@RequestBody RegisterMerchantRequest req) {
        if (req.ownerUserId() == null || req.tin() == null || req.kind() == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Missing required fields: ownerUserId, tin, kind"));
        }

        int activeCashierships = repo.countActiveCashierships(req.ownerUserId());
        CashierEligibility.BusinessRegistrationResult check = eligibility.mayRegisterBusiness(activeCashierships);
        if (!check.allowed()) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", check.reason()));
        }

        Merchant merchant = new Merchant(req.ownerUserId(), req.tin(), MerchantKind.valueOf(req.kind()));
        if (req.accounts() != null) {
            for (RegisterMerchantRequest.AccountDto a : req.accounts()) {
                merchant.addAccount(new MerchantAccount(a.accountId(), a.bankCode(), a.maskedNumber()));
            }
        }

        merchant.authorize(true, merchant.getKind() == MerchantKind.VIRTUAL);
        repo.saveMerchant(merchant);
        repo.saveGovernancePolicy(merchant.getMerchantId(), GovernancePolicy.strict(), "system");

        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of(
                "merchantId", merchant.getMerchantId(),
                "tin", merchant.getTin(),
                "authStatus", merchant.getAuthStatus().name(),
                "accounts", merchant.getAccounts()
        ));
    }

    // 2. Get Merchant Profile
    @GetMapping("/api/v1/merchants/{merchantId}")
    public ResponseEntity<?> getMerchant(@PathVariable("merchantId") String merchantId) {
        Optional<Merchant> m = repo.findMerchantById(merchantId);
        if (m.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Merchant not found"));
        }
        Merchant merchant = m.get();
        return ResponseEntity.ok(Map.of(
                "merchantId", merchant.getMerchantId(),
                "ownerUserId", merchant.getOwnerUserId(),
                "tin", merchant.getTin(),
                "kind", merchant.getKind().name(),
                "authStatus", merchant.getAuthStatus().name(),
                "accounts", merchant.getAccounts(),
                "canSell", merchant.canSell()
        ));
    }

    // 3. Onboard Cashier
    public record OnboardCashierRequest(String userId) {}

    @PostMapping("/api/v1/merchants/{merchantId}/cashiers")
    public ResponseEntity<?> onboardCashier(@PathVariable("merchantId") String merchantId, @RequestBody OnboardCashierRequest req) {
        if (req.userId() == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Missing userId"));
        }
        Optional<Merchant> m = repo.findMerchantById(merchantId);
        if (m.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Merchant not found"));
        }

        CashierEligibility.EligibilityResult check = eligibility.check(req.userId(), m.get());
        if (!check.eligible()) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", check.reason()));
        }

        Cashier cashier = new Cashier(req.userId(), merchantId);
        repo.saveCashier(cashier);

        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of(
                "cashierId", cashier.getCashierId(),
                "userId", cashier.getUserId(),
                "merchantId", cashier.getMerchantId(),
                "active", cashier.isActive()
        ));
    }

    // 4. Save Inventory Item
    public record InventoryItemRequest(String itemId, String name, BigDecimal price, Integer stock) {}

    @PostMapping("/api/v1/merchants/{merchantId}/inventory")
    public ResponseEntity<?> saveInventoryItem(@PathVariable("merchantId") String merchantId, @RequestBody InventoryItemRequest req) {
        if (req.itemId() == null || req.name() == null || req.price() == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Missing required fields: itemId, name, price"));
        }

        InventoryItem item = new InventoryItem(req.itemId(), merchantId, req.name(), Money.of(req.price()), req.stock() != null ? req.stock() : 100);
        repo.saveInventoryItem(item);

        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of(
                "itemId", item.getItemId(),
                "merchantId", item.getMerchantId(),
                "name", item.getName(),
                "price", item.getCurrentPrice().getAmount()
        ));
    }

    // 5. Lookup Inventory Item (IPriceSource)
    @GetMapping("/api/v1/merchants/{merchantId}/inventory/{itemId}")
    public ResponseEntity<?> lookupInventory(@PathVariable("merchantId") String merchantId, @PathVariable("itemId") String itemId) {
        Optional<Inventory.ItemPrice> item = repo.lookupInventory(merchantId, itemId);
        if (item.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Item not found"));
        }
        return ResponseEntity.ok(Map.of(
                "name", item.get().name(),
                "price", item.get().price().getAmount()
        ));
    }

    // 6. Update Governance Policy
    public record GovernanceRequest(String preset, String changedBy) {}

    @PutMapping("/api/v1/merchants/{merchantId}/governance")
    public ResponseEntity<?> updateGovernance(@PathVariable("merchantId") String merchantId, @RequestBody GovernanceRequest req) {
        GovernancePolicy policy = "loose".equalsIgnoreCase(req.preset()) ? GovernancePolicy.loose() : GovernancePolicy.strict();
        repo.saveGovernancePolicy(merchantId, policy, req.changedBy() != null ? req.changedBy() : "merchant-admin");
        return ResponseEntity.ok(Map.of(
                "merchantId", merchantId,
                "preset", req.preset() != null ? req.preset() : "strict",
                "qrTtlSeconds", policy.qrTtlSeconds()
        ));
    }

    // 7. Open Till Session
    public record OpenTillRequest(String cashierId, String registerId, BigDecimal openingFloat) {}

    @PostMapping("/api/v1/merchants/{merchantId}/tills/open")
    public ResponseEntity<?> openTill(@PathVariable("merchantId") String merchantId, @RequestBody OpenTillRequest req) {
        if (req.cashierId() == null || req.registerId() == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Missing required fields: cashierId, registerId"));
        }

        Optional<Merchant> merchant = repo.findMerchantById(merchantId);
        if (merchant.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Merchant not found"));
        }

        Optional<Cashier> cashier = repo.findCashierById(req.cashierId());
        if (cashier.isEmpty() || !cashier.get().isActive()) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", "Cashier not found or inactive"));
        }
        if (!cashier.get().getMerchantId().equals(merchantId)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", "Cashier belongs to a different merchant"));
        }

        if (repo.findActiveTillSession(merchantId, req.registerId()).isPresent()) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", "Register " + req.registerId() + " already has an active till session"));
        }

        if (repo.findActiveCashierSession(req.cashierId()).isPresent()) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", "Cashier " + req.cashierId() + " already has an active till session"));
        }

        Money openFloat = req.openingFloat() != null ? Money.of(req.openingFloat()) : Money.ZERO;
        TillSession session = new TillSession(merchantId, req.cashierId(), req.registerId(), openFloat);
        repo.saveTillSession(session);

        return ResponseEntity.status(HttpStatus.CREATED).body(sessionToMap(session));
    }

    // 8. Record Till Transaction
    public record TillTransactionRequest(String type, BigDecimal amount, String reference, String paymentId, String reason) {}

    @PostMapping("/api/v1/merchants/{merchantId}/tills/{sessionId}/transactions")
    public ResponseEntity<?> recordTillTx(@PathVariable("merchantId") String merchantId, @PathVariable("sessionId") String sessionId, @RequestBody TillTransactionRequest req) {
        Optional<TillSession> s = repo.findTillSessionById(sessionId);
        if (s.isEmpty() || !s.get().getMerchantId().equals(merchantId)) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Till session not found"));
        }
        TillSession session = s.get();

        if (req.amount() == null || req.type() == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Missing amount or type"));
        }

        Money amt = Money.of(req.amount());
        TillTransaction tx;
        try {
            if ("CASH_SALE".equalsIgnoreCase(req.type())) {
                tx = session.recordCashSale(amt, req.reference() != null ? req.reference() : "CASH-RECEIPT");
            } else if ("QR_SALE".equalsIgnoreCase(req.type())) {
                tx = session.recordQRSale(amt, req.reference() != null ? req.reference() : req.paymentId());
            } else if ("CASH_DROP".equalsIgnoreCase(req.type())) {
                tx = session.recordCashDrop(amt, req.reason() != null ? req.reason() : "Safe drop");
            } else {
                return ResponseEntity.badRequest().body(Map.of("error", "Invalid transaction type"));
            }
        } catch (IllegalArgumentException | IllegalStateException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }

        repo.saveTillSession(session);
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("tx", tx, "session", sessionToMap(session)));
    }

    // 9. Close Till Session
    public record CloseTillRequest(String sessionId, String registerId, String cashierId, BigDecimal countedCash, String notes) {}

    @PostMapping("/api/v1/merchants/{merchantId}/tills/close")
    public ResponseEntity<?> closeTill(@PathVariable("merchantId") String merchantId, @RequestBody CloseTillRequest req) {
        if (req.countedCash() == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Missing required field: countedCash"));
        }

        Optional<TillSession> s = Optional.empty();
        if (req.sessionId() != null) {
            s = repo.findTillSessionById(req.sessionId());
        } else if (req.registerId() != null) {
            s = repo.findActiveTillSession(merchantId, req.registerId());
        } else if (req.cashierId() != null) {
            s = repo.findActiveCashierSession(req.cashierId());
        }

        if (s.isEmpty() || !s.get().getMerchantId().equals(merchantId)) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Active till session not found"));
        }

        TillSession session = s.get();
        try {
            TillCloseReport report = session.close(Money.of(req.countedCash()), req.notes());
            repo.saveTillSession(session);
            return ResponseEntity.ok(report);
        } catch (IllegalArgumentException | IllegalStateException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // 10. Get Till Session Details
    @GetMapping("/api/v1/merchants/{merchantId}/tills/{sessionId}")
    public ResponseEntity<?> getTillSession(@PathVariable("merchantId") String merchantId, @PathVariable("sessionId") String sessionId) {
        Optional<TillSession> s = repo.findTillSessionById(sessionId);
        if (s.isEmpty() || !s.get().getMerchantId().equals(merchantId)) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Till session not found"));
        }
        return ResponseEntity.ok(sessionToMap(s.get()));
    }

    // 11. Get Active Till Session for Register
    @GetMapping("/api/v1/merchants/{merchantId}/tills/active/{registerId}")
    public ResponseEntity<?> getActiveTillForRegister(@PathVariable("merchantId") String merchantId, @PathVariable("registerId") String registerId) {
        Optional<TillSession> s = repo.findActiveTillSession(merchantId, registerId);
        if (s.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "No active till session on register " + registerId));
        }
        return ResponseEntity.ok(sessionToMap(s.get()));
    }

    private Map<String, Object> sessionToMap(TillSession s) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("sessionId", s.getSessionId());
        map.put("merchantId", s.getMerchantId());
        map.put("cashierId", s.getCashierId());
        map.put("registerId", s.getRegisterId());
        map.put("status", s.getStatus().name());
        map.put("openingFloat", s.getOpeningFloat().getAmount());
        map.put("cashSales", s.getCashSales().getAmount());
        map.put("qrSales", s.getQrSales().getAmount());
        map.put("cashDrops", s.getCashDrops().getAmount());
        map.put("expectedCash", s.getExpectedCash().getAmount());
        map.put("countedCash", s.getCountedCash() != null ? s.getCountedCash().getAmount() : null);
        map.put("cashVariance", s.getCashVariance() != null ? s.getCashVariance().getAmount() : null);
        map.put("openedAt", s.getOpenedAt().toString());
        map.put("closedAt", s.getClosedAt() != null ? s.getClosedAt().toString() : null);
        map.put("closingNotes", s.getClosingNotes());
        map.put("transactionCount", s.getTransactions().size());
        return map;
    }
}
