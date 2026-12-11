-- Payment requests ride the invoice rows in payments; these are the two
-- events they add. payment_request.created goes to the payer when the
-- request was addressed to a DAMP user; .declined goes to the requester.
INSERT INTO templates (id, event, channel, subject, body, severity) VALUES
    ('tpl_payment_request_created_inapp', 'payment_request.created', 'IN_APP', 'Payment request',
     'Request {{number}}: you have been asked to pay {{amount}} {{currency}}.', 'info'),
    ('tpl_payment_request_created_email', 'payment_request.created', 'EMAIL', 'Payment request {{number}} — {{amount}} {{currency}}',
     E'Hello,\n\nYou have been asked to pay {{amount}} {{currency}} (request {{number}}).\n\nPay or decline it here: {{payLink}}\n\n— DAMP', 'info'),
    ('tpl_payment_request_declined_inapp', 'payment_request.declined', 'IN_APP', 'Request declined',
     'Your request {{number}} for {{amount}} {{currency}} was declined.', 'warning')
ON CONFLICT (event, channel, locale) DO NOTHING;
