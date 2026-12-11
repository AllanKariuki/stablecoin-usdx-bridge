-- Launch pricing (founder/pricing.md): converting costs 1%, holding is free.
--
-- 001 seeded every fiat pair at 50 bps. The pairs a customer converts between
-- (USD, EUR, GBP, KES, both directions) move to 100 bps. Crypto pairs keep the
-- spread they were seeded with — they are disabled in the launch profile and
-- priced when they come back. The column default stays 50: a pair an admin
-- creates later states its own spread.
UPDATE pricing_pairs
   SET spread_bps = 100, updated_at = now(), updated_by = 'migration:005_launch_pricing'
 WHERE base_ccy IN ('USD', 'EUR', 'GBP', 'KES')
   AND quote_ccy IN ('USD', 'EUR', 'GBP', 'KES');

-- The launch promotion "first USD 100 converted at 0%": a quote that got it is
-- stamped here, so the revenue forgone is a query away.
ALTER TABLE quotes_issued ADD COLUMN IF NOT EXISTS promo TEXT;

-- One row per party that has been offered the promotion: when it first asked
-- for a quote (the promotion window starts there) and how much USD notional of
-- free conversions it has been given. The row is also the lock that keeps two
-- concurrent quotes from both fitting under the cap.
CREATE TABLE IF NOT EXISTS fx_promo_allowance (
    party_id        TEXT PRIMARY KEY,
    first_quote_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    used_usd        NUMERIC NOT NULL DEFAULT 0
);
