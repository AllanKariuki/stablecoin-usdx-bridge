-- Mass-market users see shillings and dollars first; crypto is opt-in. The
-- portal also shows it for anyone who already holds a crypto wallet.
ALTER TABLE user_preferences ADD COLUMN IF NOT EXISTS show_crypto BOOLEAN NOT NULL DEFAULT false;
