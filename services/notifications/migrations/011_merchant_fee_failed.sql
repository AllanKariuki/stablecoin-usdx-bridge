-- payments' MerchantFeePoller: the ledger refused a merchant's fee (typically
-- the merchant withdrew the receipt before it could be charged). An operator
-- broadcast (empty party id); the fee is not retried.
INSERT INTO templates (id, event, channel, subject, body, severity) VALUES
    ('tpl_merchant_fee_failed_inapp', 'merchant.fee_failed', 'IN_APP', 'Merchant fee not collected',
     'The {{currency}} {{amount}} fee on payment {{intentId}} to merchant {{merchantId}} was refused by the ledger: {{reason}}', 'warning')
ON CONFLICT (event, channel, locale) DO NOTHING;
