-- Pay directly in any held currency (founder/offer.md v3): a payee accepts
-- several currencies and keeps what it receives; conversion is opt-in.

-- One row per currency a WALLET merchant takes, each credited to its own
-- settlement wallet. merchants.currency / settlement_wallet_id stay as the
-- primary (what the directory shows and POS charges are denominated in).
-- RAIL merchants (external billers) have no rows: they keep their single
-- currency and are paid over their bank's rail.
CREATE TABLE IF NOT EXISTS merchant_accepted_currencies (
    merchant_id          TEXT NOT NULL REFERENCES merchants (id),
    currency             TEXT NOT NULL,
    settlement_wallet_id TEXT NOT NULL,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (merchant_id, currency)
);

INSERT INTO merchant_accepted_currencies (merchant_id, currency, settlement_wallet_id)
SELECT id, currency, settlement_wallet_id FROM merchants WHERE settlement_kind = 'WALLET'
ON CONFLICT DO NOTHING;

-- Extra currencies an invoice's issuer will take besides invoices.currency.
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS accepted_currencies TEXT[] NOT NULL DEFAULT '{}';

-- A reference-rate price for paying an invoice in one of those currencies:
-- the payable amount is fixed for a short window, single use. party_id is the
-- payer who asked, so a lock can't be spent by somebody else.
CREATE TABLE IF NOT EXISTS payment_price_locks (
    id          TEXT PRIMARY KEY,
    invoice_id  TEXT NOT NULL REFERENCES invoices (id),
    party_id    TEXT NOT NULL,
    currency    TEXT NOT NULL,
    amount      TEXT NOT NULL,
    rate        TEXT NOT NULL,
    expires_at  TIMESTAMPTZ NOT NULL,
    used_at     TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payment_price_locks_invoice_idx ON payment_price_locks (invoice_id);
