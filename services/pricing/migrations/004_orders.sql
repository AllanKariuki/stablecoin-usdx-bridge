-- Limit and stop orders (trading slice).
--
-- An order is a standing instruction to convert `amount` of from_currency
-- into to_currency once the executable rate crosses trigger_rate (units of
-- to per 1 from — the direction Aggregator.rateFor(from, to) quotes). Its
-- funds are reserved in core-ledger as a hold (hold_id) the moment it is
-- placed, so an order that is OPEN is one the party can afford; the fill
-- converts straight out of that hold.
--
-- PENDING_HOLD is the gap between writing the row and the ledger confirming
-- the hold. FILLED rows are the party's fills: filled_rate is the effective
-- rate after spread, filled_net what landed in the to wallet.
--
-- lease_until is the executor's claim (FOR UPDATE SKIP LOCKED + a lease),
-- and what cancel checks so it cannot race a fill in flight.
CREATE TABLE IF NOT EXISTS orders (
    id                    TEXT PRIMARY KEY,
    party_id              TEXT NOT NULL,
    from_wallet_id        TEXT NOT NULL,
    to_wallet_id          TEXT NOT NULL,
    from_currency         TEXT NOT NULL,
    to_currency           TEXT NOT NULL,
    amount                TEXT NOT NULL,   -- from-side decimal string
    type                  TEXT NOT NULL CHECK (type IN ('LIMIT', 'STOP')),
    trigger_rate          TEXT NOT NULL,   -- decimal string
    status                TEXT NOT NULL DEFAULT 'PENDING_HOLD'
                          CHECK (status IN ('PENDING_HOLD', 'OPEN', 'FILLED', 'CANCELLED', 'EXPIRED', 'FAILED')),
    hold_id               TEXT,
    expires_at            TIMESTAMPTZ,     -- NULL: good till cancelled
    filled_rate           TEXT,
    filled_net            TEXT,
    ledger_transaction_id TEXT,
    failure_reason        TEXT,
    lease_until           TIMESTAMPTZ,
    -- The quote the fill converts under, persisted before the conversion is
    -- attempted: core-ledger pins a response to its Idempotency-Key and
    -- refuses a different body under it, so every retry must rebuild the
    -- identical request from this. Cleared when the ledger says the quote
    -- was not converted (expired), so the next pass mints a fresh one.
    fill_quote_id         TEXT,
    fill_quote_net        TEXT,
    fill_quote_rate       TEXT,         -- effective rate after spread
    -- The caller's Idempotency-Key on POST /orders, so a retried place
    -- returns the first order instead of holding funds twice.
    client_key            TEXT,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS orders_party_idx ON orders (party_id, created_at DESC);
CREATE INDEX IF NOT EXISTS orders_live_idx ON orders (created_at) WHERE status IN ('PENDING_HOLD', 'OPEN');
CREATE UNIQUE INDEX IF NOT EXISTS orders_client_key_idx ON orders (party_id, client_key) WHERE client_key IS NOT NULL;
