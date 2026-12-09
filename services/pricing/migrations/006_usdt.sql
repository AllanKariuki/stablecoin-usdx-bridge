-- USDT joins the custodial currencies (launch profile v2: pay in what you
-- hold, with a licensed third-party stablecoin instead of issuing USD-X).
-- Same policy as the other crypto pairs: 100 bps, 30 s TTL, USD 10,000 cap.
-- Staleness and the deviation breaker are unchanged, so a stablecoin that
-- depegs against USD trips its pair like any other disagreeing feed.
INSERT INTO pricing_pairs (base_ccy, quote_ccy, spread_bps, ttl_seconds, max_notional_usd)
SELECT b.currency, q.currency, 100, 30, 10000
FROM unnest(ARRAY['USD', 'EUR', 'GBP', 'KES', 'BTC', 'ETH', 'SOL', 'USDT']) AS b(currency)
CROSS JOIN unnest(ARRAY['USD', 'EUR', 'GBP', 'KES', 'BTC', 'ETH', 'SOL', 'USDT']) AS q(currency)
WHERE b.currency <> q.currency
  AND (b.currency = 'USDT' OR q.currency = 'USDT')
ON CONFLICT (base_ccy, quote_ccy) DO NOTHING;
