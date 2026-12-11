-- +goose Up

-- Fund holds: money set aside out of a customer's wallet for a purpose (a
-- resting trading order, a savings goal) until it is captured or released.
--
-- A hold is not a flag on the wallet. Creating one posts the funds out of the
-- wallet account into the per-currency "customer funds on hold" liability
-- (GL 2400.<CCY>), so the wallet balance already excludes held money and
-- nothing else in the ledger needs an "available balance". This table is the
-- bookkeeping beside those postings: who the money belongs to, what it is
-- for, and how much of it is still held. It is updated in the same database
-- transaction as the journal entries, so the two cannot disagree.
--
-- amount is the sum ever placed (create plus top-ups); remaining is what is
-- still in the held account for this hold. UNIQUE (purpose, reference) is the
-- caller's own dedupe — one hold per order, one per goal — independent of the
-- idempotency key on any single request.
CREATE TABLE IF NOT EXISTS holds (
    id                  TEXT PRIMARY KEY,
    wallet_id           TEXT NOT NULL REFERENCES wallets (id),
    user_id             TEXT NOT NULL,
    currency            TEXT NOT NULL REFERENCES currencies (code),
    amount              NUMERIC(38, 0) NOT NULL CHECK (amount > 0),
    remaining           NUMERIC(38, 0) NOT NULL CHECK (remaining >= 0),
    status              TEXT NOT NULL DEFAULT 'ACTIVE'
                        CHECK (status IN ('ACTIVE', 'RELEASED', 'CAPTURED')),
    purpose             TEXT NOT NULL CHECK (purpose <> ''),
    reference           TEXT NOT NULL CHECK (reference <> ''),
    created_by_service  TEXT NOT NULL DEFAULT '',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uniq_holds_purpose_reference UNIQUE (purpose, reference),
    -- An ACTIVE hold holds something; a closed one holds nothing.
    CONSTRAINT chk_holds_status_remaining
        CHECK ((status = 'ACTIVE' AND remaining > 0) OR (status <> 'ACTIVE' AND remaining = 0))
);

CREATE INDEX IF NOT EXISTS idx_holds_wallet ON holds (wallet_id, status);
CREATE INDEX IF NOT EXISTS idx_holds_user   ON holds (user_id, status);

-- +goose Down

DROP TABLE IF EXISTS holds;
