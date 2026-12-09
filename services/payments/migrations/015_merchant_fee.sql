-- The merchant fee (founder/pricing.md): a merchant pays to be paid, a
-- percentage of each receipt above a free band, capped. The tier sets the
-- percentage; FOUNDING is 0% until founding_until, then STARTER.
ALTER TABLE merchants ADD COLUMN IF NOT EXISTS fee_tier TEXT NOT NULL DEFAULT 'STARTER'
    CHECK (fee_tier IN ('STARTER', 'BUSINESS', 'FOUNDING'));
ALTER TABLE merchants ADD COLUMN IF NOT EXISTS founding_until TIMESTAMPTZ;

-- What a settled receipt was charged. merchant_fee is NULL until the fee has
-- been decided ('0' is a decision: free band, founding, no rate);
-- merchant_fee_failed_reason is set when the ledger refused the charge, which
-- ends the retries.
ALTER TABLE payment_intents ADD COLUMN IF NOT EXISTS merchant_fee TEXT;
ALTER TABLE payment_intents ADD COLUMN IF NOT EXISTS merchant_fee_bps INT;
ALTER TABLE payment_intents ADD COLUMN IF NOT EXISTS merchant_fee_failed_reason TEXT;

-- Receipts settled before the fee existed were never charged one, and must not
-- be picked up by the retry pass now.
UPDATE payment_intents SET merchant_fee = '0', merchant_fee_bps = 0
 WHERE merchant_id IS NOT NULL AND status = 'SETTLED' AND merchant_fee IS NULL;

-- The retry pass's work queue.
CREATE INDEX IF NOT EXISTS payment_intents_fee_pending_idx ON payment_intents (settled_at)
 WHERE merchant_id IS NOT NULL AND status = 'SETTLED' AND merchant_fee IS NULL AND merchant_fee_failed_reason IS NULL;
