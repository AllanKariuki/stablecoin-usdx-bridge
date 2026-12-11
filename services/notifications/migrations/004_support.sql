-- Support tickets: a customer opens a ticket and converses with staff.
--
-- Lives here because this service already owns customer communication — a
-- staff reply is delivered through the same templates, preferences and
-- delivery log as every other message.

CREATE TABLE IF NOT EXISTS support_tickets (
    id              TEXT PRIMARY KEY,
    party_id        TEXT NOT NULL,
    subject         TEXT NOT NULL,
    category        TEXT NOT NULL CHECK (category IN ('ACCOUNT', 'PAYMENT', 'WALLET', 'VERIFICATION', 'OTHER')),
    transaction_ref TEXT,
    status          TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'PENDING_CUSTOMER', 'RESOLVED', 'CLOSED')),
    assignee        TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS support_tickets_party_idx  ON support_tickets (party_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS support_tickets_status_idx ON support_tickets (status, updated_at);

CREATE TABLE IF NOT EXISTS support_messages (
    id              TEXT PRIMARY KEY,
    ticket_id       TEXT NOT NULL REFERENCES support_tickets (id),
    author_party_id TEXT NOT NULL,
    author_kind     TEXT NOT NULL CHECK (author_kind IN ('CUSTOMER', 'STAFF', 'SYSTEM')),
    body            TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS support_messages_ticket_idx ON support_messages (ticket_id, created_at);

INSERT INTO templates (id, event, channel, subject, body, severity) VALUES
    ('tpl_support_reply_inapp', 'support.reply', 'IN_APP', 'Support replied',
     'New reply on "{{subject}}": {{preview}}', 'info'),
    ('tpl_support_reply_email', 'support.reply', 'EMAIL', 'Re: {{subject}}',
     E'Hello,\n\nOur support team replied to your ticket "{{subject}}":\n\n{{preview}}\n\nOpen Help > My tickets to read the full thread and respond.\n\n— DAMP', 'info')
ON CONFLICT (event, channel, locale) DO NOTHING;
