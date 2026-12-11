-- The withdrawal promise (payments' PromisePoller). promise_paid goes to the
-- customer; withdrawal.late is an operator broadcast (empty party id), shown
-- live to everyone watching like a reconciliation break.
INSERT INTO templates (id, event, channel, subject, body, severity) VALUES
    ('tpl_withdrawal_promise_paid_inapp', 'withdrawal.promise_paid', 'IN_APP', 'We added {{currency}} {{amount}} to your account',
     'Your withdrawal took longer than {{minutes}} minutes, so we''ve added {{currency}} {{amount}} to your account.', 'success'),
    ('tpl_withdrawal_promise_paid_email', 'withdrawal.promise_paid', 'EMAIL', 'We added {{currency}} {{amount}} to your account',
     E'Hello,\n\nYour withdrawal took longer than {{minutes}} minutes, so we''ve added {{currency}} {{amount}} to your account. Any fee on that withdrawal is refunded too.\n\n— DAMP', 'success'),
    ('tpl_withdrawal_late_inapp', 'withdrawal.late', 'IN_APP', 'Withdrawal running late',
     'M-Pesa withdrawal {{intentId}} for {{amount}} {{currency}} is past 20 minutes ({{status}}). The promise pays out at 30.', 'warning')
ON CONFLICT (event, channel, locale) DO NOTHING;
