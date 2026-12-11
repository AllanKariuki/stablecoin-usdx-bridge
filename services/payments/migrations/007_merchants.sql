-- Merchant directory: external billers (seeded, party_id NULL) and DAMP
-- companies that applied and were approved by ops. A merchant settles either
-- into a DAMP wallet (WALLET: paid like a WALLET beneficiary, internal
-- transfer) or over a bank institution (RAIL: paid like a BANK beneficiary).
CREATE TABLE IF NOT EXISTS merchants (
    id                   TEXT PRIMARY KEY,
    party_id             TEXT,
    name                 TEXT NOT NULL,
    category             TEXT NOT NULL CHECK (category IN
                           ('UTILITIES','AIRTIME','INTERNET_TV','STREAMING','SHOPPING','EDUCATION','GOVERNMENT','OTHER')),
    description          TEXT NOT NULL DEFAULT '',
    currency             TEXT NOT NULL,
    settlement_kind      TEXT NOT NULL CHECK (settlement_kind IN ('WALLET','RAIL')),
    settlement_wallet_id TEXT,
    bank_id              TEXT REFERENCES banks (id),
    account_ref          TEXT,
    reference_label      TEXT NOT NULL DEFAULT 'Account number',
    reference_pattern    TEXT NOT NULL DEFAULT '^.{1,64}$',
    status               TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','SUSPENDED')),
    review_note          TEXT NOT NULL DEFAULT '',
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (settlement_kind <> 'WALLET' OR settlement_wallet_id IS NOT NULL),
    CHECK (settlement_kind <> 'RAIL' OR (bank_id IS NOT NULL AND account_ref IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS merchants_listing_idx ON merchants (status, category, name);
CREATE INDEX IF NOT EXISTS merchants_party_idx ON merchants (party_id) WHERE party_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS saved_merchants (
    id             TEXT PRIMARY KEY,
    party_id       TEXT NOT NULL,
    merchant_id    TEXT NOT NULL REFERENCES merchants (id),
    bill_reference TEXT NOT NULL,
    nickname       TEXT NOT NULL DEFAULT '',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (party_id, merchant_id, bill_reference)
);

ALTER TABLE payment_intents ADD COLUMN IF NOT EXISTS merchant_id TEXT;
ALTER TABLE payment_intents ADD COLUMN IF NOT EXISTS bill_reference TEXT;
CREATE INDEX IF NOT EXISTS payment_intents_merchant_idx
    ON payment_intents (party_id, merchant_id) WHERE merchant_id IS NOT NULL;

-- A schedule pays either a beneficiary or a merchant, never both.
ALTER TABLE scheduled_payments ALTER COLUMN beneficiary_id DROP NOT NULL;
ALTER TABLE scheduled_payments ADD COLUMN IF NOT EXISTS merchant_id TEXT;
ALTER TABLE scheduled_payments ADD COLUMN IF NOT EXISTS bill_reference TEXT;
ALTER TABLE scheduled_payments DROP CONSTRAINT IF EXISTS scheduled_payments_payee_check;
ALTER TABLE scheduled_payments ADD CONSTRAINT scheduled_payments_payee_check
    CHECK ((beneficiary_id IS NULL) <> (merchant_id IS NULL));

-- shortcut: M-Pesa paybill (B2B) isn't implemented, so seeded billers settle
-- over bank rails. Swap bank_id for the paybill institution once it exists.
INSERT INTO merchants (id, name, category, description, currency, settlement_kind, bank_id, account_ref,
                       reference_label, reference_pattern, status) VALUES
    ('mer_kenya_power',   'Kenya Power (prepaid)', 'UTILITIES',   'Buy prepaid electricity tokens.',   'KES', 'RAIL', 'bank_equity', 'biller_kenya_power',   'Meter number',   '^\d{11}$',            'APPROVED'),
    ('mer_nairobi_water', 'Nairobi Water',         'UTILITIES',   'Pay your water bill.',              'KES', 'RAIL', 'bank_kcb',    'biller_nairobi_water', 'Account number', '^\d{6,12}$',          'APPROVED'),
    ('mer_safaricom_air', 'Safaricom Airtime',     'AIRTIME',     'Top up airtime for any Safaricom line.', 'KES', 'RAIL', 'bank_equity', 'biller_safaricom_air', 'Phone number', '^(?:254|0)7\d{8}$',   'APPROVED'),
    ('mer_zuku',          'Zuku Fiber',            'INTERNET_TV', 'Home internet and TV.',             'KES', 'RAIL', 'bank_kcb',    'biller_zuku',          'Account number', '^\d{6,12}$',          'APPROVED'),
    ('mer_dstv',          'DStv',                  'INTERNET_TV', 'Renew your DStv subscription.',     'KES', 'RAIL', 'bank_equity', 'biller_dstv',          'Smartcard number', '^\d{10}$',        'APPROVED'),
    ('mer_kra',           'KRA',                   'GOVERNMENT',  'Pay taxes against a payment registration number.', 'KES', 'RAIL', 'bank_kcb', 'biller_kra', 'PRN', '^\d{13}$',     'APPROVED'),
    ('mer_uon',           'University Fees',       'EDUCATION',   'Pay tuition against a student number.', 'KES', 'RAIL', 'bank_equity', 'biller_uon',      'Student number', '^[A-Za-z0-9/-]{4,20}$', 'APPROVED'),
    ('mer_netflix',       'Netflix',               'STREAMING',   'Pay your Netflix subscription.',    'USD', 'RAIL', 'bank_chase',  'biller_netflix',       'Account email',  '^[^@\s]+@[^@\s]+\.[^@\s]+$', 'APPROVED'),
    ('mer_spotify',       'Spotify',               'STREAMING',   'Pay your Spotify subscription.',    'USD', 'RAIL', 'bank_chase',  'biller_spotify',       'Account email',  '^[^@\s]+@[^@\s]+\.[^@\s]+$', 'APPROVED'),
    ('mer_jumia',         'Jumia',                 'SHOPPING',    'Pay for a Jumia order.',            'KES', 'RAIL', 'bank_kcb',    'biller_jumia',         'Order number',   '^\d{6,12}$',          'APPROVED')
ON CONFLICT (id) DO NOTHING;
