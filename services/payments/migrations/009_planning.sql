-- Financial planning. Spending is derived from settled outflow intents, so
-- nothing here stores a transaction: only the party's own choices (category
-- overrides, budgets, goals) and the alert dedupe.

CREATE TABLE IF NOT EXISTS intent_categories (
    intent_id  TEXT PRIMARY KEY,
    party_id   TEXT NOT NULL,
    category   TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS budgets (
    id            TEXT PRIMARY KEY,
    party_id      TEXT NOT NULL,
    category      TEXT NOT NULL,
    currency      TEXT NOT NULL,
    monthly_limit TEXT NOT NULL,   -- decimal string at the currency's scale
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (party_id, category, currency)
);

-- One row per (budget, month, threshold) already announced; the insert that
-- wins is the one that enqueues the notification.
CREATE TABLE IF NOT EXISTS budget_alerts (
    budget_id TEXT NOT NULL REFERENCES budgets (id) ON DELETE CASCADE,
    month     TEXT NOT NULL,       -- YYYY-MM
    threshold INT  NOT NULL,
    PRIMARY KEY (budget_id, month, threshold)
);

-- A goal's money is a core-ledger fund hold on wallet_id (hold_id, created on
-- the first contribution); the saved amount is read from the hold.
CREATE TABLE IF NOT EXISTS savings_goals (
    id            TEXT PRIMARY KEY,
    party_id      TEXT NOT NULL,
    name          TEXT NOT NULL,
    wallet_id     TEXT NOT NULL,
    currency      TEXT NOT NULL,
    target_amount TEXT NOT NULL,
    target_date   DATE,
    hold_id       TEXT,
    status        TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'COMPLETED', 'CLOSED')),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS savings_goals_party_idx ON savings_goals (party_id, created_at DESC);

CREATE TABLE IF NOT EXISTS goal_movements (
    id              TEXT PRIMARY KEY,
    goal_id         TEXT NOT NULL REFERENCES savings_goals (id),
    kind            TEXT NOT NULL CHECK (kind IN ('CONTRIBUTE', 'WITHDRAW')),
    amount          TEXT NOT NULL,
    idempotency_key TEXT NOT NULL UNIQUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
