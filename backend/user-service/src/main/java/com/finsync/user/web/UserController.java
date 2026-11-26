package com.finsync.user.web;

import com.finsync.common.domain.Money;
import com.finsync.user.client.IPullGatewayClient;
import com.finsync.user.domain.*;
import com.finsync.user.infrastructure.PostgresPullRepository;
import com.finsync.user.infrastructure.PostgresUserRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.*;

@RestController
public class UserController {

    private final PostgresUserRepository userRepo;
    private final PostgresPullRepository pullRepo;
    private IPullGatewayClient gatewayClient;
    private final String pepper;
    private final String connectionTokenSecret;

    @Autowired
    public UserController(PostgresUserRepository userRepo, PostgresPullRepository pullRepo) {
        this.userRepo = userRepo;
        this.pullRepo = pullRepo;
        this.pepper = System.getenv().getOrDefault("NATIONAL_ID_PEPPER", "dev-national-id-pepper-secret");
        this.connectionTokenSecret = System.getenv().getOrDefault("CONNECTION_TOKEN_SECRET", "dev-connection-token-encryption-secret");
        this.gatewayClient = new DefaultMockGatewayClient();
    }

    public UserController(
            PostgresUserRepository userRepo,
            PostgresPullRepository pullRepo,
            IPullGatewayClient gatewayClient,
            String pepper,
            String connectionTokenSecret
    ) {
        this.userRepo = userRepo;
        this.pullRepo = pullRepo;
        this.gatewayClient = gatewayClient != null ? gatewayClient : new DefaultMockGatewayClient();
        this.pepper = pepper != null ? pepper : "dev-national-id-pepper-secret";
        this.connectionTokenSecret = connectionTokenSecret != null ? connectionTokenSecret : "dev-connection-token-encryption-secret";
    }

    public void setGatewayClient(IPullGatewayClient gatewayClient) {
        this.gatewayClient = gatewayClient;
    }

    @GetMapping("/health")
    public ResponseEntity<Map<String, Object>> health() {
        return ResponseEntity.ok(Map.of("status", "UP", "service", "user-service", "port", 3001));
    }

    // 1. Register User (AUD-PLAT-013 Peppered National ID)
    public record RegisterUserRequest(String nationalId, String phone) {}

    @PostMapping("/api/v1/users")
    public ResponseEntity<?> register(@RequestBody RegisterUserRequest req) {
        if (req.nationalId() == null || req.phone() == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Missing required fields: nationalId, phone"));
        }
        User user = User.register(req.nationalId(), req.phone(), pepper);
        // Default to verified for sandbox
        user.setKycStatus(KYCStatus.VERIFIED);
        userRepo.save(user);

        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of(
                "userId", user.getUserId(),
                "phone", user.getPhone(),
                "kycStatus", user.getKycStatus().name(),
                "roles", user.getRoles()
        ));
    }

    // 2. Get User Profile
    @GetMapping("/api/v1/users/{userId}")
    public ResponseEntity<?> getUser(@PathVariable("userId") String userId) {
        Optional<User> u = userRepo.findById(userId);
        if (u.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "User not found"));
        }
        User user = u.get();
        return ResponseEntity.ok(Map.of(
                "userId", user.getUserId(),
                "phone", user.getPhone(),
                "kycStatus", user.getKycStatus().name(),
                "roles", user.getRoles()
        ));
    }

    // 3. Issue KYC Pack
    @PostMapping("/api/v1/users/{userId}/kyc-pack")
    public ResponseEntity<?> issueKYCPack(@PathVariable("userId") String userId) {
        Optional<User> u = userRepo.findById(userId);
        if (u.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "User not found"));
        }
        try {
            KYCPack pack = u.get().generateKYCPack("signing-secret");
            return ResponseEntity.ok(Map.of(
                    "userId", pack.getUserId(),
                    "proofs", pack.getProofs(),
                    "kycPackJWT", pack.getSignature()
            ));
        } catch (IllegalStateException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // 4. Link Bank Account
    public record LinkAccountRequest(String bankCode, String maskedNumber) {}

    @PostMapping("/api/v1/users/{userId}/accounts/linked")
    public ResponseEntity<?> linkAccount(@PathVariable("userId") String userId, @RequestBody LinkAccountRequest req) {
        LinkedBankAccount acc = new LinkedBankAccount(UUID.randomUUID().toString(), userId, req.bankCode(), req.maskedNumber(), true);
        userRepo.saveLinkedAccount(acc);
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of(
                "accountId", acc.getAccountId(),
                "userId", acc.getUserId(),
                "bankCode", acc.getBankCode(),
                "maskedNumber", acc.getMaskedNumber(),
                "isDefault", acc.isDefault()
        ));
    }

    // 5. Initiate IPS Connect
    public record InitiateConnectRequest(String linkedAccountId) {}

    @PostMapping("/api/v1/users/{userId}/connect/initiate")
    public ResponseEntity<?> initiateIPSConnect(@PathVariable("userId") String userId, @RequestBody InitiateConnectRequest req) {
        Optional<LinkedBankAccount> accOpt = userRepo.findLinkedAccountById(req.linkedAccountId());
        if (accOpt.isEmpty() || !accOpt.get().getUserId().equals(userId)) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Linked bank account not found"));
        }
        LinkedBankAccount acc = accOpt.get();

        IPullGatewayClient.IPSConnectResult connRes = gatewayClient.initiateIPSConnect(userId, acc.getBankCode(), "kyc-pack-jwt");
        ConnectedAccount conn = new ConnectedAccount(userId, acc.getAccountId(), acc.getBankCode(), connRes.sessionId());
        pullRepo.saveConnectedAccount(conn);

        return ResponseEntity.ok(Map.of(
                "connectionId", conn.getConnectionId(),
                "sessionId", connRes.sessionId(),
                "redirectUrl", connRes.redirectUrl()
        ));
    }

    // 6. Connect Callback (Bank Authorization redirect)
    public record ConnectCallbackRequest(String sessionId, String connectionToken, String status) {}

    @PostMapping("/api/v1/users/connect/callback")
    public ResponseEntity<?> connectCallback(@RequestBody ConnectCallbackRequest req) {
        Optional<ConnectedAccount> connOpt = pullRepo.findConnectedAccountBySessionId(req.sessionId());
        if (connOpt.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Session not found"));
        }
        ConnectedAccount conn = connOpt.get();
        if ("AUTHORIZED".equalsIgnoreCase(req.status())) {
            conn.authorize(req.connectionToken(), connectionTokenSecret);
            pullRepo.saveConnectedAccount(conn);
            return ResponseEntity.ok(Map.of("status", "AUTHORIZED", "connectionId", conn.getConnectionId()));
        } else {
            conn.reject();
            pullRepo.saveConnectedAccount(conn);
            return ResponseEntity.badRequest().body(Map.of("status", "REJECTED"));
        }
    }

    // 7. NPG Card Pull (Route A)
    public record NPGCardPullRequest(String pan, String cvv, String expiry, BigDecimal amount, String idempotencyKey) {}

    @PostMapping("/api/v1/users/{userId}/pull/npg")
    public ResponseEntity<?> pullNPG(@PathVariable("userId") String userId, @RequestBody NPGCardPullRequest req) {
        if (req.amount() == null || req.idempotencyKey() == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Missing required fields: amount, idempotencyKey"));
        }
        if (pullRepo.findPullRequestByIdempotencyKey(req.idempotencyKey()).isPresent()) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", "Duplicate idempotency key"));
        }

        Money amt = Money.of(req.amount());
        PullRequest pr = new PullRequest(userId, PullRoute.NPG, amt, req.idempotencyKey());
        pullRepo.savePullRequest(pr);

        try {
            String cardToken = gatewayClient.tokenizeNPG(req.pan(), req.cvv(), req.expiry());
            IPullGatewayClient.NPGPullResult pullRes = gatewayClient.pullFundsNPG(cardToken, amt, req.idempotencyKey());
            if ("OK".equals(pullRes.status())) {
                Money newBal = gatewayClient.creditPayerLedger(userId, pullRes.pullRef(), amt, "NPG");
                pr.succeed(pullRes.pullRef());
                pullRepo.savePullRequest(pr);
                return ResponseEntity.ok(Map.of(
                        "pullId", pr.getPullId(),
                        "pullRef", pullRes.pullRef(),
                        "status", "SUCCEEDED",
                        "amount", amt.getAmount(),
                        "newBalance", newBal.getAmount()
                ));
            } else {
                pr.fail(pullRes.reason());
                pullRepo.savePullRequest(pr);
                return ResponseEntity.badRequest().body(Map.of("error", pullRes.reason()));
            }
        } catch (Exception e) {
            pr.fail(e.getMessage());
            pullRepo.savePullRequest(pr);
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // 8. IPS Digital Account Pull (Route B)
    public record IPSDigitalPullRequest(String linkedAccountId, BigDecimal amount, String idempotencyKey) {}

    @PostMapping("/api/v1/users/{userId}/pull/ips")
    public ResponseEntity<?> pullIPS(@PathVariable("userId") String userId, @RequestBody IPSDigitalPullRequest req) {
        if (req.amount() == null || req.idempotencyKey() == null || req.linkedAccountId() == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Missing required fields"));
        }
        if (pullRepo.findPullRequestByIdempotencyKey(req.idempotencyKey()).isPresent()) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", "Duplicate idempotency key"));
        }

        Optional<ConnectedAccount> connOpt = pullRepo.findActiveConnectedAccount(userId, req.linkedAccountId());
        if (connOpt.isEmpty()) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", "No authorized connection found for this account. Complete IPS connect first."));
        }

        Money amt = Money.of(req.amount());
        PullRequest pr = new PullRequest(userId, PullRoute.IPS, amt, req.idempotencyKey());
        pullRepo.savePullRequest(pr);

        String decryptedToken = connOpt.get().decryptToken(connectionTokenSecret);
        IPullGatewayClient.IPSPullResult pullRes = gatewayClient.pullFundsIPS(decryptedToken, amt, req.idempotencyKey());
        if ("PENDING".equals(pullRes.status())) {
            pr.succeed(pullRes.pullRef());
            pullRepo.savePullRequest(pr);
            return ResponseEntity.accepted().body(Map.of(
                    "pullId", pr.getPullId(),
                    "pullRef", pullRes.pullRef(),
                    "status", "PENDING"
            ));
        } else {
            pr.fail(pullRes.reason());
            pullRepo.savePullRequest(pr);
            return ResponseEntity.badRequest().body(Map.of("error", pullRes.reason()));
        }
    }

    // 9. List User Pull Requests
    @GetMapping("/api/v1/users/{userId}/pulls")
    public ResponseEntity<?> getUserPulls(@PathVariable("userId") String userId) {
        return ResponseEntity.ok(pullRepo.findPullsByUserId(userId));
    }

    private static class DefaultMockGatewayClient implements IPullGatewayClient {
        @Override
        public String tokenizeNPG(String pan, String cvv, String expiry) {
            return "npg-token-mock";
        }

        @Override
        public NPGPullResult pullFundsNPG(String npgCardToken, Money amount, String idempotencyKey) {
            return new NPGPullResult("PULL-NPG-" + UUID.randomUUID().toString().substring(0, 8), "OK", amount, null);
        }

        @Override
        public IPSConnectResult initiateIPSConnect(String userId, String bankCode, String kycPackJWT) {
            String sid = "SESS-" + UUID.randomUUID().toString().substring(0, 8);
            return new IPSConnectResult(sid, "https://sandbox.ethswitch.et/ips?sess=" + sid);
        }

        @Override
        public IPSPullResult pullFundsIPS(String connectionToken, Money amount, String idempotencyKey) {
            return new IPSPullResult("PULL-IPS-" + UUID.randomUUID().toString().substring(0, 8), "PENDING", null);
        }

        @Override
        public Money creditPayerLedger(String userId, String pullRef, Money amount, String route) {
            return amount;
        }
    }
}
