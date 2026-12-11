-- Scheduled and recurring payments. One row per schedule; the poller claims
-- due rows on a lease and runs occurrence runs_done + 1, whose intent
-- idempotency key (sched:<id>:<occurrence>) makes a crash-and-rerun safe.
--   attempt      failed tries at the current occurrence (3 = give up, record FAILED, move on)
--   lease_until  hides a claimed row from other pollers while one works it
CREATE TABLE IF NOT EXISTS scheduled_payments (
    id               TEXT PRIMARY KEY,
    party_id         TEXT NOT NULL,
    beneficiary_id   TEXT NOT NULL,
    amount           TEXT NOT NULL,
    currency         TEXT NOT NULL,
    source_wallet_id TEXT,
    description      TEXT NOT NULL DEFAULT '',
    frequency        TEXT NOT NULL CHECK (frequency IN ('ONCE', 'WEEKLY', 'MONTHLY', 'EVERY_N_DAYS')),
    interval_days    INT CHECK (interval_days BETWEEN 1 AND 365),
    next_run_at      TIMESTAMPTZ NOT NULL,
    -- The anchor every occurrence is computed from (see nextSlot), so retries
    -- and late runs never drift the schedule.
    start_at         TIMESTAMPTZ NOT NULL,
    end_at           TIMESTAMPTZ,
    remaining_runs   INT,
    runs_done        INT NOT NULL DEFAULT 0,
    attempt          INT NOT NULL DEFAULT 0,
    status           TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'PAUSED', 'CANCELLED', 'COMPLETED')),
    lease_until      TIMESTAMPTZ,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS scheduled_payments_due_idx ON scheduled_payments (status, next_run_at);
CREATE INDEX IF NOT EXISTS scheduled_payments_party_idx ON scheduled_payments (party_id, created_at DESC);

CREATE TABLE IF NOT EXISTS scheduled_payment_runs (
    id          TEXT PRIMARY KEY,
    schedule_id TEXT NOT NULL REFERENCES scheduled_payments (id),
    occurrence  INT NOT NULL,
    intent_id   TEXT,
    status      TEXT NOT NULL CHECK (status IN ('SUCCEEDED', 'FAILED')),
    error       TEXT NOT NULL DEFAULT '',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (schedule_id, occurrence)
);
