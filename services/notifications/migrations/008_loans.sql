-- Loan lifecycle events from payments; each goes to the borrower.
INSERT INTO templates (id, event, channel, subject, body, severity) VALUES
    ('tpl_loan_approved_inapp', 'loan.approved', 'IN_APP', 'Loan approved',
     'Your {{product}} application for {{principal}} {{currency}} was approved.', 'success'),
    ('tpl_loan_declined_inapp', 'loan.declined', 'IN_APP', 'Loan declined',
     'Your {{product}} application for {{principal}} {{currency}} was declined: {{note}}', 'warning'),
    ('tpl_loan_disbursed_inapp', 'loan.disbursed', 'IN_APP', 'Loan disbursed',
     '{{principal}} {{currency}} has been paid into your wallet. Your first installment is due {{firstDueDate}}.', 'success'),
    ('tpl_loan_disbursed_email', 'loan.disbursed', 'EMAIL', 'Your loan of {{principal}} {{currency}} is disbursed',
     E'Hello,\n\n{{principal}} {{currency}} has been paid into your wallet. Your first installment is due {{firstDueDate}}.\n\nSee the schedule under Loans.\n\n— DAMP', 'success'),
    ('tpl_loan_repaid_inapp', 'loan.repaid', 'IN_APP', 'Loan fully repaid',
     'Your {{product}} loan of {{principal}} {{currency}} is fully repaid.', 'success'),
    ('tpl_loan_installment_overdue_inapp', 'loan.installment_overdue', 'IN_APP', 'Loan installment overdue',
     'Installment {{seq}} of your loan was due {{dueDate}}. A late fee of {{lateFee}} {{currency}} applies.', 'warning'),
    ('tpl_loan_installment_overdue_email', 'loan.installment_overdue', 'EMAIL', 'Loan installment overdue',
     E'Hello,\n\nInstallment {{seq}} of your loan was due {{dueDate}} and is now overdue. A late fee of {{lateFee}} {{currency}} applies.\n\nRepay under Loans to avoid default.\n\n— DAMP', 'warning'),
    ('tpl_loan_defaulted_inapp', 'loan.defaulted', 'IN_APP', 'Loan in default',
     'Your {{product}} loan is in default with {{outstanding}} {{currency}} outstanding.', 'critical'),
    ('tpl_loan_defaulted_email', 'loan.defaulted', 'EMAIL', 'Your loan is in default',
     E'Hello,\n\nYour {{product}} loan is in default with {{outstanding}} {{currency}} outstanding, after an installment went 90 days unpaid. Please contact support.\n\n— DAMP', 'critical')
ON CONFLICT (event, channel, locale) DO NOTHING;
