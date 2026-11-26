package com.finsync.merchant.domain;

import java.time.Instant;
import java.util.*;

/**
 * Governance Policy (OCP): configurable rules per merchant for till operations and QR generation.
 */
public class GovernancePolicy {

    public enum Actor { CASHIER, MERCHANT }
    public enum Action { CREATE_CART, ISSUE_PAYMENT, OFFER_DISCOUNT }

    public record GovernanceContext(Actor actor, Action action, double amount) {}

    public record RuleResult(boolean allowed, boolean requiresApproval, String reason) {
        public static RuleResult ok() {
            return new RuleResult(true, false, null);
        }
        public static RuleResult needsApproval() {
            return new RuleResult(true, true, null);
        }
        public static RuleResult denied(String reason) {
            return new RuleResult(false, false, reason);
        }
    }

    public interface IGovernanceRule {
        String id();
        RuleResult evaluate(GovernanceContext ctx);
    }

    public record CartCreationRule(boolean enabled) implements IGovernanceRule {
        @Override
        public String id() { return "cart-creation"; }
        @Override
        public RuleResult evaluate(GovernanceContext c) {
            if (c.actor() == Actor.CASHIER && c.action() == Action.CREATE_CART && !enabled) {
                return RuleResult.denied("Cashiers may not create carts");
            }
            return RuleResult.ok();
        }
    }

    public record ApprovalRule(double threshold) implements IGovernanceRule {
        @Override
        public String id() { return "approval"; }
        @Override
        public RuleResult evaluate(GovernanceContext c) {
            if (c.actor() == Actor.CASHIER && c.action() == Action.ISSUE_PAYMENT && c.amount() > threshold) {
                return RuleResult.needsApproval();
            }
            return RuleResult.ok();
        }
    }

    public record DiscountRule(boolean cashierMayOffer) implements IGovernanceRule {
        @Override
        public String id() { return "discount"; }
        @Override
        public RuleResult evaluate(GovernanceContext c) {
            if (c.actor() == Actor.CASHIER && c.action() == Action.OFFER_DISCOUNT && !cashierMayOffer) {
                return RuleResult.denied("Only the merchant can approve discounts");
            }
            return RuleResult.ok();
        }
    }

    public record CashierLimitRule(double maxPayment) implements IGovernanceRule {
        @Override
        public String id() { return "cashier-limit"; }
        @Override
        public RuleResult evaluate(GovernanceContext c) {
            if (c.actor() == Actor.CASHIER && c.action() != Action.OFFER_DISCOUNT && c.amount() > maxPayment) {
                return RuleResult.denied("Over the cashier payment limit");
            }
            return RuleResult.ok();
        }
    }

    public record QrExpiryRule(int ttlSeconds) implements IGovernanceRule {
        public static final int MIN = 30;
        public static final int MAX = 900;

        public QrExpiryRule {
            if (ttlSeconds < MIN || ttlSeconds > MAX) {
                throw new IllegalArgumentException("QR expiry must be " + MIN + "-" + MAX + " seconds");
            }
        }

        @Override
        public String id() { return "qr-expiry"; }
        @Override
        public RuleResult evaluate(GovernanceContext c) {
            return RuleResult.ok();
        }
    }

    public record AuditEntry(Instant at, String by, String ruleId, String before, String after) {}

    private final Map<String, IGovernanceRule> rules = new LinkedHashMap<>();
    private final List<AuditEntry> audit = new ArrayList<>();

    public GovernancePolicy(Collection<IGovernanceRule> rules) {
        for (IGovernanceRule rule : rules) {
            this.rules.put(rule.id(), rule);
        }
    }

    public static GovernancePolicy strict() {
        return new GovernancePolicy(List.of(
                new CartCreationRule(true),
                new ApprovalRule(0.0),
                new DiscountRule(false),
                new CashierLimitRule(5000.0),
                new QrExpiryRule(120)
        ));
    }

    public static GovernancePolicy loose() {
        return new GovernancePolicy(List.of(
                new CartCreationRule(true),
                new ApprovalRule(10000.0),
                new DiscountRule(true),
                new CashierLimitRule(50000.0),
                new QrExpiryRule(600)
        ));
    }

    public Collection<IGovernanceRule> getRules() {
        return Collections.unmodifiableCollection(rules.values());
    }

    public Optional<IGovernanceRule> getRule(String id) {
        return Optional.ofNullable(rules.get(id));
    }

    public int qrTtlSeconds() {
        IGovernanceRule r = rules.get("qr-expiry");
        if (r instanceof QrExpiryRule qr) {
            return qr.ttlSeconds();
        }
        return 120;
    }

    public RuleResult evaluate(GovernanceContext ctx) {
        boolean requiresApproval = false;
        for (IGovernanceRule rule : rules.values()) {
            RuleResult res = rule.evaluate(ctx);
            if (!res.allowed()) {
                return res;
            }
            requiresApproval = requiresApproval || res.requiresApproval();
        }
        return new RuleResult(true, requiresApproval, null);
    }
}
