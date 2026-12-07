import { useNavigate } from 'react-router-dom';
import { LifeBuoy } from 'lucide-react';
import { apiErrorMessage } from '@damp/web-shared/api';
import { supportApi } from '@damp/web-shared/api/support';
import { timeAgo, useAsync } from '@damp/web-shared/lib';
import { Card, CardHeader, DataTable, LinkButton, StatusBadge } from '@damp/web-shared/ui';

export default function TicketsTab() {
  const navigate = useNavigate();
  const tickets = useAsync(() => supportApi.tickets(), []);
  return (
    <Card>
      <CardHeader title="My tickets" description="Your conversations with our support team." actions={<LinkButton to="/help/contact" size="sm">New ticket</LinkButton>} />
      <DataTable
        caption="Support tickets"
        rows={tickets.data}
        loading={tickets.loading}
        error={tickets.error ? apiErrorMessage(tickets.error) : undefined}
        onRetry={tickets.reload}
        rowKey={(t) => t.id}
        onRowClick={(t) => navigate(`/help/tickets/${encodeURIComponent(t.id)}`)}
        empty={{ icon: <LifeBuoy className="size-6" aria-hidden />, title: 'No tickets yet', body: 'When you contact us, the conversation shows up here.' }}
        columns={[
          { key: 'subject', header: 'Subject', render: (t) => <span className="font-semibold text-ink">{t.subject}</span> },
          { key: 'updated', header: 'Updated', render: (t) => <span className="text-[13px] text-muted">{timeAgo(t.updatedAt)}</span>, hideOnMobile: true },
          { key: 'status', header: 'Status', align: 'right', render: (t) => <StatusBadge status={t.status} /> },
        ]}
      />
    </Card>
  );
}
