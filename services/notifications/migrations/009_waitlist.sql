-- Pre-licence waitlist. Lives here because this service owns customer contact
-- and consent; a row is only ever written with consent = true.

CREATE TABLE IF NOT EXISTS waitlist (
    id            TEXT PRIMARY KEY,
    name          TEXT NOT NULL,
    phone         TEXT,
    email         TEXT,
    holds_dollars TEXT NOT NULL CHECK (holds_dollars IN ('YES_USDT', 'YES_FREELANCE', 'YES_FAMILY_ABROAD', 'NO')),
    source        TEXT,
    consent       BOOLEAN NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (phone IS NOT NULL OR email IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS waitlist_email_uq ON waitlist (lower(email));
CREATE UNIQUE INDEX IF NOT EXISTS waitlist_phone_uq ON waitlist (phone) WHERE phone IS NOT NULL;
