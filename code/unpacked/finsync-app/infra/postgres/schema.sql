-- FinSync on EthSwitch: Database Schema DDL (PostgreSQL 16)
-- Target: ACID Compliance, Double-Entry Invariants, Transactional Outbox Pattern

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. USERS & LINKED BANK ACCOUNTS
CREATE TABLE IF NOT EXISTS users (
    user_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    national_id_hash VARCHAR(64) NOT NULL UNIQUE,
    phone VARCHAR(20) NOT NULL UNIQUE,
    kyc_status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (kyc_status IN ('PENDING', 'VERIFIED', 'REJECTED')),
    roles TEXT[] NOT NULL DEFAULT ARRAY['COMMON_USER'],
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS linked_bank_accounts (
    account_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
    bank_code VARCHAR(20) NOT NULL,
    bank_reference VARCHAR(100) NOT NULL,
    masked_number VARCHAR(30) NOT NULL,
    approval_status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (approval_status IN ('PENDING', 'APPROVED', 'REVOKED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payment_limits (
    user_id UUID PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
    per_payment NUMERIC(12,2) CHECK (per_payment > 0),
    per_day NUMERIC(12,2) CHECK (per_day > 0),
    per_merchant_per_day NUMERIC(12,2) CHECK (per_merchant_per_day > 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. MERCHANTS, CASHIERS & GOVERNANCE
CREATE TABLE IF NOT EXISTS merchants (
    merchant_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
    tin VARCHAR(30) NOT NULL UNIQUE,
    kind VARCHAR(20) NOT NULL CHECK (kind IN ('PHYSICAL', 'VIRTUAL')),
    auth_status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (auth_status IN ('PENDING', 'AUTHORIZED', 'REJECTED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS merchant_accounts (
    account_id VARCHAR(100) PRIMARY KEY,
    merchant_id UUID NOT NULL REFERENCES merchants(merchant_id) ON DELETE CASCADE,
    bank_code VARCHAR(20) NOT NULL,
    masked_number VARCHAR(30) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 7. DUAL PULL ROUTES: IPS CONNECTED ACCOUNTS & PULL REQUEST REGISTRY (v3.0)
-- ============================================================================
CREATE TABLE IF NOT EXISTS connected_accounts (
    connection_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    linked_account_id UUID NOT NULL,
    session_id TEXT NOT NULL UNIQUE,
    encrypted_token TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    authorized_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS pull_requests (
    pull_ref TEXT PRIMARY KEY,
    user_id UUID NOT NULL,
    route VARCHAR(10) NOT NULL CHECK (route IN ('NPG', 'IPS')),
    idempotency_key TEXT NOT NULL UNIQUE,
    amount NUMERIC(18, 2) NOT NULL CHECK (amount > 0),
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    credited_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS cashiers (
    cashier_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
    merchant_id UUID NOT NULL REFERENCES merchants(merchant_id) ON DELETE CASCADE,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 7. DUAL PULL ROUTES: IPS CONNECTED ACCOUNTS & PULL REQUEST REGISTRY (v3.0)
-- ============================================================================
CREATE TABLE IF NOT EXISTS connected_accounts (
    connection_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    linked_account_id UUID NOT NULL,
    session_id TEXT NOT NULL UNIQUE,
    encrypted_token TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    authorized_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS pull_requests (
    pull_ref TEXT PRIMARY KEY,
    user_id UUID NOT NULL,
    route VARCHAR(10) NOT NULL CHECK (route IN ('NPG', 'IPS')),
    idempotency_key TEXT NOT NULL UNIQUE,
    amount NUMERIC(18, 2) NOT NULL CHECK (amount > 0),
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    credited_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS governance_policies (
    merchant_id UUID PRIMARY KEY REFERENCES merchants(merchant_id) ON DELETE CASCADE,
    rules JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS governance_audit_log (
    entry_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    merchant_id UUID NOT NULL REFERENCES merchants(merchant_id) ON DELETE CASCADE,
    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    changed_by VARCHAR(100) NOT NULL,
    rule_id VARCHAR(50) NOT NULL,
    before_state JSONB,
    after_state JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS inventory_items (
    merchant_id UUID NOT NULL REFERENCES merchants(merchant_id) ON DELETE CASCADE,
    item_id VARCHAR(100) NOT NULL,
    name VARCHAR(200) NOT NULL,
    price NUMERIC(12,2) NOT NULL CHECK (price >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (merchant_id, item_id)
);

-- 3. PAYMENTS & QR STATE
CREATE TABLE IF NOT EXISTS payment_requests (
    payment_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    merchant_id UUID NOT NULL REFERENCES merchants(merchant_id) ON DELETE RESTRICT,
    destination_account_id VARCHAR(100) NOT NULL REFERENCES merchant_accounts(account_id) ON DELETE RESTRICT,
    created_by_role VARCHAR(20) NOT NULL,
    created_by_id VARCHAR(100) NOT NULL,
    mode VARCHAR(20) NOT NULL CHECK (mode IN ('ITEM_QR', 'ASSIGNED', 'CART')),
    status VARCHAR(30) NOT NULL CHECK (status IN (
        'DRAFT', 'PENDING_APPROVAL', 'ASSIGNED', 'ISSUED', 'PAID', 'SETTLED', 'EXPIRED', 'CANCEL_REQUESTED', 'CANCELLED'
    )),
    assigned_to UUID REFERENCES cashiers(cashier_id) ON DELETE SET NULL,
    total NUMERIC(12,2) NOT NULL CHECK (total > 0),
    qr_token TEXT,
    qr_expires_at TIMESTAMPTZ,
    paid_by_payer_id UUID REFERENCES users(user_id) ON DELETE SET NULL,
    paid_by_bank_account_id VARCHAR(100),
    cancel_requested_by VARCHAR(100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payment_lines (
    line_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id UUID NOT NULL REFERENCES payment_requests(payment_id) ON DELETE CASCADE,
    item_id VARCHAR(100) NOT NULL,
    name VARCHAR(200) NOT NULL,
    unit_price NUMERIC(12,2) NOT NULL CHECK (unit_price >= 0),
    qty INT NOT NULL CHECK (qty > 0)
);

-- 4. DOUBLE-ENTRY LEDGER (Merchant & Cashier Books)
CREATE TABLE IF NOT EXISTS journals (
    journal_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id VARCHAR(100) NOT NULL,
    owner_type VARCHAR(20) NOT NULL CHECK (owner_type IN ('MERCHANT', 'CASHIER', 'PAYER')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (owner_id, owner_type)
);

CREATE TABLE IF NOT EXISTS journal_entries (
    entry_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    journal_id UUID NOT NULL REFERENCES journals(journal_id) ON DELETE CASCADE,
    ref VARCHAR(100) NOT NULL,
    posted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS posting_lines (
    posting_line_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entry_id UUID NOT NULL REFERENCES journal_entries(entry_id) ON DELETE CASCADE,
    account VARCHAR(50) NOT NULL CHECK (account IN (
        'RECEIVABLE', 'SALES', 'BANK', 'PENDING_COLLECTION', 'DUE_TO_MERCHANT',
        'ETHSWITCH_FLOAT', 'PAYER_BALANCE', 'MERCHANT_PAYABLE', 'ETHSWITCH_SETTLEMENT'
    )),
    debit NUMERIC(12,2) CHECK (debit > 0),
    credit NUMERIC(12,2) CHECK (credit > 0),
    CHECK (
        (debit IS NOT NULL AND credit IS NULL) OR
        (credit IS NOT NULL AND debit IS NULL)
    )
);

-- 5. DELIVERY ESCROW & FUND LOCKS
CREATE TABLE IF NOT EXISTS delivery_orders (
    order_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payer_id UUID NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
    merchant_id UUID NOT NULL REFERENCES merchants(merchant_id) ON DELETE RESTRICT,
    provider_id VARCHAR(100),
    status VARCHAR(30) NOT NULL CHECK (status IN (
        'REQUESTED', 'FUNDS_LOCKED', 'MERCHANT_CONFIRMED', 'PICKED_UP', 'DELIVERED', 'SETTLED', 'CANCEL_REQUESTED', 'CANCELLED'
    )),
    item_total NUMERIC(12,2) NOT NULL CHECK (item_total > 0),
    delivery_fee NUMERIC(12,2) NOT NULL CHECK (delivery_fee >= 0),
    service_fee NUMERIC(12,2) NOT NULL CHECK (service_fee >= 0),
    dest_lat NUMERIC(9,6) NOT NULL,
    dest_lng NUMERIC(9,6) NOT NULL,
    scan_radius_meters INT NOT NULL DEFAULT 100,
    qr_token TEXT,
    lock_id VARCHAR(100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. TRANSACTIONAL OUTBOX (Reliable Kafka Event Streaming)
CREATE TABLE IF NOT EXISTS outbox_events (
    outbox_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    aggregate_type VARCHAR(50) NOT NULL,
    aggregate_id VARCHAR(100) NOT NULL,
    event_type VARCHAR(100) NOT NULL,
    payload JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    published_at TIMESTAMPTZ,
    retry_count INT NOT NULL DEFAULT 0,
    last_error TEXT
);

CREATE TABLE IF NOT EXISTS outbox_dlq (
    dlq_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    outbox_id UUID NOT NULL,
    aggregate_type VARCHAR(50) NOT NULL,
    aggregate_id VARCHAR(100) NOT NULL,
    event_type VARCHAR(100) NOT NULL,
    payload JSONB NOT NULL,
    retry_count INT NOT NULL,
    failed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_error TEXT
);

-- INDEXES FOR PERFORMANCE
CREATE INDEX IF NOT EXISTS idx_payment_requests_merchant ON payment_requests(merchant_id, status);
CREATE INDEX IF NOT EXISTS idx_journal_entries_ref ON journal_entries(ref);
CREATE INDEX IF NOT EXISTS idx_posting_lines_entry ON posting_lines(entry_id);
CREATE INDEX IF NOT EXISTS idx_outbox_unpublished ON outbox_events(created_at) WHERE published_at IS NULL;

-- INV-6: Deferred Double-Entry Balance Constraint Trigger (AUD-PLAT-012)
CREATE OR REPLACE FUNCTION enforce_double_entry_balance()
RETURNS TRIGGER AS $$
DECLARE
    v_entry_id UUID;
    v_debits NUMERIC(12,2);
    v_credits NUMERIC(12,2);
    v_count INT;
BEGIN
    v_entry_id := COALESCE(NEW.entry_id, OLD.entry_id);
    IF NOT EXISTS (SELECT 1 FROM journal_entries WHERE entry_id = v_entry_id) THEN
        RETURN NULL;
    END IF;
    SELECT COALESCE(SUM(debit), 0), COALESCE(SUM(credit), 0), COUNT(*)
    INTO v_debits, v_credits, v_count
    FROM posting_lines
    WHERE entry_id = v_entry_id;

    IF v_count < 2 OR v_debits <= 0 OR v_debits <> v_credits THEN
        RAISE EXCEPTION 'INV-6 violation: journal_entry % is unbalanced (debits=%, credits=%, lines=%)',
            v_entry_id, v_debits, v_credits, v_count;
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_posting_lines_balance ON posting_lines;
CREATE CONSTRAINT TRIGGER trg_posting_lines_balance
AFTER INSERT OR UPDATE OR DELETE ON posting_lines
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION enforce_double_entry_balance();
