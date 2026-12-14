-- The name/email/country an applicant submitted with the case, kept so the
-- review queue shows a person rather than only a party id. Nullable: cases
-- submitted before this migration never recorded them.
ALTER TABLE kyc_cases
    ADD COLUMN IF NOT EXISTS applicant_name    TEXT,
    ADD COLUMN IF NOT EXISTS applicant_email   TEXT,
    ADD COLUMN IF NOT EXISTS applicant_country TEXT;
