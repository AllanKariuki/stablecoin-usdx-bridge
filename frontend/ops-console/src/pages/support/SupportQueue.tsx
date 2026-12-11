import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LifeBuoy } from 'lucide-react';
import { apiErrorMessage } from '@damp/web-shared/api';
import { supportApi, type TicketStatus } from '@damp/web-shared/api/support';
import { humanize, timeAgo, useAsync } from '@damp/web-shared/lib';
import { Card, DataTable, PageHeader, Segmented, StatusBadge } from '@damp/web-shared/ui';
import { ListToolbar, SummaryStrip } from '../../components/ListToolbar';
import { PAGE_SIZES, useSearch } from '../../list';

type Assigned = 'me' | 'unassigned' | 'any';

export default function SupportQueue() {
  const navigate = useNavigate();
  const [status, setStatus] = useState<TicketStatus | ''>('');
  const [assigned, setAssigned] = useState<Assigned>('any');
  const tickets = useAsync(() => supportApi.queue(status || undefined, assigned), [status, assigned]);
  const search = useSearch(tickets.data, (t) => [t.subject, t.category, t.partyId, t.transactionRef ?? '']);
  const count = (s: TicketStatus) => (tickets.data ?? []).filter((t) => t.status === s).length;

  return (
    <>
      <PageHeader eyebrow="Support" title="Support queue" description="Customer tickets across all accounts. Reply, then resolve once the customer is helped." />
      <SummaryStrip
        loading={tickets.loading}
        items={[
          { label: 'Tickets shown', value: tickets.data?.length ?? 0, tone: 'action' },
          { label: 'Open', value: count('OPEN'), tone: 'warn' },
          { label: 'Waiting on customer', value: count('PENDING_CUSTOMER'), tone: 'cyan' },
          { label: 'Resolved', value: count('RESOLVED') },
        ]}
      />
      <Card className="reveal">
        <ListToolbar search={{ value: search.query, onChange: search.setQuery, placeholder: 'Search subject, category or customer' }}>
          <Segmented
            label="Ticket status"
            value={status}
            onChange={setStatus}
            options={[
              { value: '', label: 'All' },
              { value: 'OPEN', label: 'Open' },
              { value: 'PENDING_CUSTOMER', label: 'Waiting' },
              { value: 'RESOLVED', label: 'Resolved' },
              { value: 'CLOSED', label: 'Closed' },
            ]}
          />
          <Segmented
            label="Assignee"
            value={assigned}
            onChange={setAssigned}
            options={[
              { value: 'any', label: 'Anyone' },
              { value: 'me', label: 'Me' },
              { value: 'unassigned', label: 'Unassigned' },
            ]}
          />
        </ListToolbar>
        <DataTable
          caption="Support tickets"
          rows={search.filtered}
          pageSize={10}
          pageSizeOptions={PAGE_SIZES}
          resetKey={`${status}|${assigned}|${search.query}`}
          loading={tickets.loading}
          error={tickets.error ? apiErrorMessage(tickets.error) : undefined}
          onRetry={tickets.reload}
          rowKey={(t) => t.id}
          onRowClick={(t) => navigate(`/support/${encodeURIComponent(t.id)}`)}
          empty={{ icon: <LifeBuoy className="size-6" aria-hidden />, title: 'No tickets', body: 'Tickets appear here when a customer contacts support.' }}
          columns={[
            { key: 'subject', header: 'Subject', render: (t) => <span className="text-ink">{t.subject}</span> },
            { key: 'cat', header: 'Category', render: (t) => humanize(t.category), hideOnMobile: true },
            { key: 'owner', header: 'Assigned', render: (t) => (t.assignee ? <span className="font-mono text-[12.5px]">{t.assignee.slice(0, 12)}</span> : <span className="text-subtle">Unassigned</span>), hideOnMobile: true },
            { key: 'age', header: 'Updated', render: (t) => <span className="text-[13px] text-muted">{timeAgo(t.updatedAt)}</span> },
            { key: 'status', header: 'Status', align: 'right', render: (t) => <StatusBadge status={t.status} /> },
          ]}
        />
      </Card>
    </>
  );
}
