-- Per-user display preferences. A row exists only once the user has saved
-- something; absence means the defaults below.
CREATE TABLE IF NOT EXISTS user_preferences (
    party_id         TEXT PRIMARY KEY REFERENCES parties (id) ON DELETE CASCADE,
    display_currency TEXT NOT NULL DEFAULT 'USD',
    locale           TEXT NOT NULL DEFAULT 'en-KE',
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
