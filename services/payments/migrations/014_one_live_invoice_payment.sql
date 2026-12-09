-- At most one live payment per invoice. Two concurrent pays with different
-- idempotency keys used to both reach the rail/ledger and move money twice,
-- because the invoice is only marked PAID at settlement. A failed or cancelled
-- attempt frees the invoice for another try.
CREATE UNIQUE INDEX IF NOT EXISTS uniq_payment_intents_live_invoice
    ON payment_intents (invoice_id)
 WHERE invoice_id IS NOT NULL AND status IN ('REQUIRES_ACTION', 'PROCESSING', 'SETTLED');
