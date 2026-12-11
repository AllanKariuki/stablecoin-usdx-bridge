-- Point-of-sale charges are invoices with kind = 'CHARGE': a merchant's
-- short-lived, payer-less demand for money, paid through the pay link / QR.
--   merchant_id  the WALLET merchant being paid; set on CHARGE rows only.
ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_kind_check;
ALTER TABLE invoices ADD CONSTRAINT invoices_kind_check CHECK (kind IN ('INVOICE', 'REQUEST', 'CHARGE'));
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS merchant_id TEXT;
CREATE INDEX IF NOT EXISTS invoices_merchant_idx ON invoices (merchant_id, created_at DESC) WHERE merchant_id IS NOT NULL;
