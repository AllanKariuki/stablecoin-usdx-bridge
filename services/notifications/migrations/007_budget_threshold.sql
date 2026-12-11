-- A budget crossed 80% or 100% of its monthly limit; goes to the budget's owner.
INSERT INTO templates (id, event, channel, subject, body, severity) VALUES
    ('tpl_budget_threshold_inapp', 'budget.threshold', 'IN_APP', 'Budget alert',
     'You have used {{threshold}}% of your {{category}} budget: {{spent}} of {{limit}} {{currency}} this month.', 'warning')
ON CONFLICT (event, channel, locale) DO NOTHING;
