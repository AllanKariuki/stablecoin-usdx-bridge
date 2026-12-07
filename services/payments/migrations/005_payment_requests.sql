-- Payment requests are invoices with kind = 'REQUEST' (slice: payment
-- requests and receive): same table, pay link, void, audit and outbox.
--   kind        INVOICE | REQUEST.
--   expires_at  REQUEST only (NULL = never). An OPEN row past it stops
--               resolving and can't be paid; it is reported as EXPIRED
--               rather than rewritten, so no sweeper is needed.
-- DECLINED joins the status vocabulary: the payer refused a request.
ALTER TABLE invoices
    ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'INVOICE' CHECK (kind IN ('INVOICE', 'REQUEST')),
    ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;

ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_status_check;
ALTER TABLE invoices ADD CONSTRAINT invoices_status_check
    CHECK (status IN ('DRAFT', 'OPEN', 'PAID', 'VOID', 'OVERDUE', 'DECLINED'));
