-- Launch promotions a party may use once (first-round-trip: a waived B2C
-- charge on the first withdrawal, the C2B charge credited back on the first
-- top-up). The unique key is the once-per-party guarantee; intent_id is the
-- intent that took it, so a retry of that same intent still sees its promo.
CREATE TABLE IF NOT EXISTS promo_redemptions (
    party_id    TEXT NOT NULL,
    promo       TEXT NOT NULL,
    intent_id   TEXT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (party_id, promo)
);
