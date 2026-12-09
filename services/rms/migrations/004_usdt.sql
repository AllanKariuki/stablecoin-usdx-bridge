-- USDT is a custodial crypto like BTC/ETH/SOL: it needs a custodian row, an
-- allowed currency and an exposure mandate (rms fails closed without one, so
-- no USDT quote could be minted). The launch limit is 250,000 USDT each way.
ALTER TABLE custodians DROP CONSTRAINT IF EXISTS custodians_currency_check;
ALTER TABLE custodians ADD CONSTRAINT custodians_currency_check
    CHECK (currency IN ('USD', 'EUR', 'GBP', 'KES', 'BTC', 'ETH', 'SOL', 'USDT'));

INSERT INTO custodians (id, name, currency, provider, account_ref, config)
VALUES ('crypto-usdt', 'Crypto Custody — USDT', 'USDT', 'stub', 'DAMP-CRYPTO-USDT-001', '{"drift": "0"}')
ON CONFLICT (id) DO NOTHING;

INSERT INTO exposure_limits (currency, max_short, max_long, updated_by)
VALUES ('USDT', 250000, 250000, 'seed')
ON CONFLICT (currency) DO NOTHING;
