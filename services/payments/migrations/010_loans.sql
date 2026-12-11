-- Loans. The money lives in core-ledger (product movements keyed by the loan
-- id); this schema holds the product catalogue, the application/underwriting
-- workflow and the repayment schedule.

CREATE TABLE IF NOT EXISTS loan_products (
    id                  TEXT PRIMARY KEY,
    name                TEXT NOT NULL,
    currency            TEXT NOT NULL,
    min_amount          TEXT NOT NULL,   -- decimal strings at the currency's scale
    max_amount          TEXT NOT NULL,
    term_months_options INT[] NOT NULL,
    apr_bps             INT NOT NULL,
    origination_fee_bps INT NOT NULL,
    late_fee            TEXT NOT NULL,   -- flat, charged once per overdue installment
    min_score           INT NOT NULL,
    active              BOOLEAN NOT NULL DEFAULT TRUE
);

INSERT INTO loan_products (id, name, currency, min_amount, max_amount, term_months_options, apr_bps, origination_fee_bps, late_fee, min_score) VALUES
    ('lp_quick',  'Quick loan',     'KES', '1000.00', '50000.00',  '{1,3}',    1800, 200, '200.00', 550),
    ('lp_salary', 'Salary advance', 'KES', '5000.00', '200000.00', '{3,6,12}', 1400, 150, '500.00', 650),
    ('lp_usd',    'USD personal',   'USD', '100.00',  '5000.00',   '{6,12}',   1200, 100, '5.00',   700)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS loans (
    id                    TEXT PRIMARY KEY,
    party_id              TEXT NOT NULL,
    product_id            TEXT NOT NULL REFERENCES loan_products (id),
    wallet_id             TEXT NOT NULL,   -- disbursement and repayment wallet
    currency              TEXT NOT NULL,
    principal             TEXT NOT NULL,
    term_months           INT NOT NULL,
    apr_bps               INT NOT NULL,
    fee                   TEXT NOT NULL,   -- origination fee
    status                TEXT NOT NULL DEFAULT 'APPLIED' CHECK (status IN
        ('APPLIED', 'APPROVED', 'DECLINED', 'DISBURSED', 'REPAID', 'DEFAULTED', 'WRITTEN_OFF', 'CANCELLED')),
    score_at_application  INT NOT NULL,
    decision_note         TEXT NOT NULL DEFAULT '',
    approvals             JSONB NOT NULL DEFAULT '[]',   -- [{staffId, at}]
    declined_by           TEXT,
    disbursed_tx_id       TEXT,
    outstanding_principal TEXT NOT NULL,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS loans_party_idx  ON loans (party_id, created_at DESC);
CREATE INDEX IF NOT EXISTS loans_status_idx ON loans (status, created_at);
-- One open application or active loan per party and product.
CREATE UNIQUE INDEX IF NOT EXISTS loans_one_open_idx ON loans (party_id, product_id)
    WHERE status IN ('APPLIED', 'APPROVED', 'DISBURSED', 'DEFAULTED');

CREATE TABLE IF NOT EXISTS loan_installments (
    id             TEXT PRIMARY KEY,
    loan_id        TEXT NOT NULL REFERENCES loans (id),
    seq            INT NOT NULL,
    due_date       DATE NOT NULL,
    principal_due  TEXT NOT NULL,
    interest_due   TEXT NOT NULL,
    fee_due        TEXT NOT NULL DEFAULT '0',   -- the late fee, once overdue
    paid_principal TEXT NOT NULL DEFAULT '0',
    paid_interest  TEXT NOT NULL DEFAULT '0',
    paid_fee       TEXT NOT NULL DEFAULT '0',
    status         TEXT NOT NULL DEFAULT 'DUE' CHECK (status IN ('DUE', 'PAID', 'OVERDUE')),
    paid_at        TIMESTAMPTZ,
    UNIQUE (loan_id, seq)
);
CREATE INDEX IF NOT EXISTS loan_installments_open_idx ON loan_installments (due_date) WHERE status <> 'PAID';

-- A repayment's idempotency record: a retried POST /repay replays instead of
-- allocating the same money to the schedule twice.
CREATE TABLE IF NOT EXISTS loan_repayments (
    loan_id         TEXT NOT NULL REFERENCES loans (id),
    idempotency_key TEXT NOT NULL,
    amount          TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (loan_id, idempotency_key)
);
