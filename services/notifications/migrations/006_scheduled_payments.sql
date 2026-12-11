-- A scheduled payment gave up after its retries; goes to the schedule's owner.
INSERT INTO templates (id, event, channel, subject, body, severity) VALUES
    ('tpl_scheduled_payment_failed_inapp', 'scheduled_payment.failed', 'IN_APP', 'Scheduled payment failed',
     'Your scheduled payment of {{amount}} {{currency}} could not be made: {{reason}}', 'warning'),
    ('tpl_scheduled_payment_failed_email', 'scheduled_payment.failed', 'EMAIL', 'Scheduled payment failed — {{amount}} {{currency}}',
     E'Hello,\n\nYour scheduled payment of {{amount}} {{currency}} could not be made after several attempts: {{reason}}\n\nNo money moved. Review it under Payments > Scheduled.\n\n— DAMP', 'warning')
ON CONFLICT (event, channel, locale) DO NOTHING;
