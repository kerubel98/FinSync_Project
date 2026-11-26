package com.finsync.payment.domain;

import com.finsync.common.domain.Money;

import java.time.Instant;
import java.util.*;

/**
 * PaymentRequest Aggregate Root (FSM).
 * Non-negotiable Invariants:
 *  1. Money flows strictly to authorized MerchantAccount destinations (INV-2).
 *  2. Prices strictly resolve from inventory catalogs (INV-3).
 *  3. Monetary sums are strictly rounded and aggregated via Money (INV-6, AUD-PLAT-020).
 *  4. Valid state machine transitions only.
 */
public class PaymentRequest {

    public record CreatedBy(Role role, String id) {}
    public record SignedQR(String token, Instant expiresAt) {}
    public record PaidBy(String payerId, String bankAccountId) {}

    public record ItemOrder(String itemId, int qty) {}

    public record CreateParams(
            String merchantId,
            String destinationAccountId,
            Set<String> registeredAccountIds,
            CreatedBy createdBy,
            PaymentMode mode,
            List<ItemOrder> items,
            IPriceSource prices
    ) {}

    private final String paymentId;
    private final String merchantId;
    private final String destinationAccountId;
    private final CreatedBy createdBy;
    private final PaymentMode mode;
    private final List<LineItem> lines;

    private PaymentStatus status;
    private String assignedTo;
    private SignedQR qr;
    private PaidBy paidBy;
    private String cancelRequestedBy;

    private PaymentRequest(
            String paymentId,
            String merchantId,
            String destinationAccountId,
            CreatedBy createdBy,
            PaymentMode mode,
            List<LineItem> lines,
            PaymentStatus status
    ) {
        this.paymentId = paymentId != null ? paymentId : UUID.randomUUID().toString();
        this.merchantId = Objects.requireNonNull(merchantId, "merchantId must not be null");
        this.destinationAccountId = Objects.requireNonNull(destinationAccountId, "destinationAccountId must not be null");
        this.createdBy = Objects.requireNonNull(createdBy, "createdBy must not be null");
        this.mode = Objects.requireNonNull(mode, "mode must not be null");
        this.lines = Collections.unmodifiableList(new ArrayList<>(lines));
        this.status = status != null ? status : PaymentStatus.DRAFT;
    }

    public static PaymentRequest create(CreateParams p) {
        Objects.requireNonNull(p, "CreateParams must not be null");
        if (p.registeredAccountIds() == null || !p.registeredAccountIds().contains(p.destinationAccountId())) {
            throw new IllegalArgumentException("Beneficiary lockdown: destination account " + p.destinationAccountId() + " is not a registered merchant account");
        }
        if (p.items() == null || p.items().isEmpty()) {
            throw new IllegalArgumentException("A payment needs at least one item");
        }

        List<LineItem> resolvedLines = new ArrayList<>();
        for (ItemOrder item : p.items()) {
            if (item.qty() <= 0) {
                throw new IllegalArgumentException("Quantity must be a positive whole number");
            }
            Optional<IPriceSource.ItemPrice> priceOpt = p.prices().lookup(p.merchantId(), item.itemId());
            if (priceOpt.isEmpty()) {
                throw new IllegalArgumentException("Item not listed in merchant catalog: " + item.itemId());
            }
            IPriceSource.ItemPrice price = priceOpt.get();
            resolvedLines.add(new LineItem(item.itemId(), price.name(), price.price(), item.qty()));
        }

        return new PaymentRequest(
                UUID.randomUUID().toString(),
                p.merchantId(),
                p.destinationAccountId(),
                p.createdBy(),
                p.mode(),
                resolvedLines,
                PaymentStatus.DRAFT
        );
    }

    public static PaymentRequest rehydrate(
            String paymentId,
            String merchantId,
            String destinationAccountId,
            CreatedBy createdBy,
            PaymentMode mode,
            List<LineItem> lines,
            PaymentStatus status,
            String assignedTo,
            SignedQR qr,
            PaidBy paidBy,
            String cancelRequestedBy
    ) {
        PaymentRequest pr = new PaymentRequest(paymentId, merchantId, destinationAccountId, createdBy, mode, lines, status);
        pr.assignedTo = assignedTo;
        pr.qr = qr;
        pr.paidBy = paidBy;
        pr.cancelRequestedBy = cancelRequestedBy;
        return pr;
    }

    public String getPaymentId() {
        return paymentId;
    }

    public String getMerchantId() {
        return merchantId;
    }

    public String getDestinationAccountId() {
        return destinationAccountId;
    }

    public CreatedBy getCreatedBy() {
        return createdBy;
    }

    public PaymentMode getMode() {
        return mode;
    }

    public List<LineItem> getLines() {
        return lines;
    }

    public PaymentStatus getStatus() {
        return status;
    }

    public String getAssignedTo() {
        return assignedTo;
    }

    public SignedQR getQr() {
        return qr;
    }

    public PaidBy getPaidBy() {
        return paidBy;
    }

    public String getCancelRequestedBy() {
        return cancelRequestedBy;
    }

    public Money getTotal() {
        Money sum = Money.ZERO;
        for (LineItem line : lines) {
            sum = sum.plus(line.lineTotal());
        }
        return sum;
    }

    private void move(Set<PaymentStatus> validFrom, PaymentStatus to) {
        if (!validFrom.contains(this.status)) {
            throw new IllegalStateException("Illegal transition " + this.status + " -> " + to);
        }
        this.status = to;
    }

    public void submitForApproval() {
        move(Set.of(PaymentStatus.DRAFT), PaymentStatus.PENDING_APPROVAL);
    }

    public void approve(Role by, SignedQR qr) {
        if (by != Role.MERCHANT) {
            throw new IllegalArgumentException("Only the merchant can approve");
        }
        move(Set.of(PaymentStatus.PENDING_APPROVAL), PaymentStatus.ISSUED);
        this.qr = Objects.requireNonNull(qr, "qr must not be null");
    }

    public void issueWithoutApproval(SignedQR qr, boolean policyRequiresApproval) {
        if (policyRequiresApproval) {
            throw new IllegalStateException("Governance requires merchant approval for this payment");
        }
        move(Set.of(PaymentStatus.DRAFT), PaymentStatus.ISSUED);
        this.qr = Objects.requireNonNull(qr, "qr must not be null");
    }

    public void assignTo(String cashierId, Role by) {
        if (by != Role.MERCHANT || this.createdBy.role() != Role.MERCHANT) {
            throw new IllegalArgumentException("Only the merchant can assign a pending payment");
        }
        move(Set.of(PaymentStatus.DRAFT), PaymentStatus.ASSIGNED);
        this.assignedTo = Objects.requireNonNull(cashierId, "cashierId must not be null");
    }

    public void issueFromAssigned(String cashierId, SignedQR qr) {
        if (!Objects.equals(cashierId, this.assignedTo)) {
            throw new IllegalArgumentException("Only the assigned cashier can collect this payment");
        }
        move(Set.of(PaymentStatus.ASSIGNED), PaymentStatus.ISSUED);
        this.qr = Objects.requireNonNull(qr, "qr must not be null");
    }

    public void markPaid(String payerId, String bankAccountId, Instant now) {
        if (this.qr != null && now.isAfter(this.qr.expiresAt())) {
            expire(now);
            throw new IllegalStateException("Payment code expired");
        }
        move(Set.of(PaymentStatus.ISSUED), PaymentStatus.PAID);
        this.paidBy = new PaidBy(payerId, bankAccountId);
    }

    public void markSettled() {
        move(Set.of(PaymentStatus.PAID), PaymentStatus.SETTLED);
    }

    public void expire(Instant now) {
        if (this.status == PaymentStatus.ISSUED && this.qr != null && now.isAfter(this.qr.expiresAt())) {
            this.status = PaymentStatus.EXPIRED;
        }
    }

    public void requestCancel(String byId) {
        move(Set.of(PaymentStatus.ASSIGNED, PaymentStatus.ISSUED), PaymentStatus.CANCEL_REQUESTED);
        this.cancelRequestedBy = byId;
    }

    public void approveCancel(Role by) {
        if (by != Role.MERCHANT) {
            throw new IllegalArgumentException("Only the merchant can approve a cancellation");
        }
        move(Set.of(PaymentStatus.CANCEL_REQUESTED), PaymentStatus.CANCELLED);
    }
}
