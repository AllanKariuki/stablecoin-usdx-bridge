-- The withdrawal promise: an M-Pesa withdrawal that has not arrived within
-- PROMISE_MINUTES gets any DAMP fee back plus a fixed credit (founder/offer.md).
--
-- One row per late withdrawal. It is created when the 20-minute ops alert
-- fires (flagged_at) or, for a withdrawal that settled late between polls,
-- when the payout is claimed. The primary key is what makes the alert and the
-- payout once-per-intent however many pollers run.
CREATE TABLE IF NOT EXISTS withdrawal_promises (
    intent_id      TEXT PRIMARY KEY REFERENCES payment_intents (id),
    party_id       TEXT NOT NULL,
    flagged_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    paid_at        TIMESTAMPTZ,
    credit_amount  TEXT,
    -- NULL while undetermined: the withdrawal fee is only charged when the
    -- ledger withdrawal posts, so a payout made before the withdrawal settles
    -- learns its fee refund afterwards. '0' once known to be nothing.
    fee_refund     TEXT,
    ledger_tx_id   TEXT,
    -- The Nairobi calendar day of the payout, for the one-per-customer-per-day cap.
    payout_day     DATE,
    -- Why a late withdrawal was recorded but not paid (the day's payout was taken).
    skipped_reason TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS withdrawal_promises_one_payout_per_day
    ON withdrawal_promises (party_id, payout_day) WHERE paid_at IS NOT NULL;

-- The ledger fee the withdrawal posted, read off the ledger response at
-- settlement; NULL until a withdrawal settles. A promise payout refunds it.
ALTER TABLE payment_intents ADD COLUMN IF NOT EXISTS withdrawal_fee TEXT;
