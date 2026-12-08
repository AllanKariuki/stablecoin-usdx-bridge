import { useState } from 'react';
import { ClipboardList, Download } from 'lucide-react';
import { apiErrorMessage } from '@damp/web-shared/api';
import { HOLDS_DOLLARS_OPTIONS, waitlistApi } from '@damp/web-shared/api/launch';
import { humanize, timeAgo, useAsync } from '@damp/web-shared/lib';
import { Button, Callout, Card, DataTable, PageHeader } from '@damp/web-shared/ui';
import { ListToolbar, SummaryStrip } from '../../components/ListToolbar';
import { PAGE_SIZES, useSearch } from '../../list';

/** Who joined the pre-licence waitlist (services/notifications), with the CSV for outreach. */
export default function Waitlist() {
  const list = useAsync(() => waitlistApi.list(), []);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const search = useSearch(list.data, (e) => [e.name, e.phone, e.email, e.source]);

  const count = (pred: (e: NonNullable<typeof list.data>[number]) => boolean) => (list.data ?? []).filter(pred).length;
  const sources = [...new Set((list.data ?? []).map((e) => e.source ?? 'direct'))];

  return (
    <>
      <PageHeader
        eyebrow="Admin"
        title="Waitlist"
        description="People who asked to hear from us when we open. Contact them only after the licence is granted."
        actions={
          <Button
            icon={<Download className="size-4" aria-hidden />}
            loading={downloading}
            onClick={async () => {
              setDownloading(true);
              setDownloadError(null);
              try {
                await waitlistApi.downloadCsv();
              } catch (err) {
                setDownloadError(apiErrorMessage(err));
              } finally {
                setDownloading(false);
              }
            }}
          >
            Download CSV
          </Button>
        }
      />
      {downloadError && <Callout tone="danger">{downloadError}</Callout>}
      <SummaryStrip
        loading={list.loading}
        items={[
          { label: 'On the list', value: list.data?.length ?? 0, tone: 'action' },
          ...HOLDS_DOLLARS_OPTIONS.map((o) => ({ label: humanize(o.value), value: count((e) => e.holdsDollars === o.value) })),
          ...sources.map((s) => ({ label: `From ${s}`, value: count((e) => (e.source ?? 'direct') === s), tone: 'cyan' as const })),
        ]}
      />
      <Card className="reveal">
        <ListToolbar search={{ value: search.query, onChange: search.setQuery, placeholder: 'Search name, phone, email or source' }} />
        <DataTable
          caption="Waitlist"
          rows={search.filtered}
          pageSize={10}
          pageSizeOptions={PAGE_SIZES}
          resetKey={search.query}
          loading={list.loading}
          error={list.error ? apiErrorMessage(list.error) : undefined}
          onRetry={list.reload}
          rowKey={(e) => `${e.createdAt}|${e.phone ?? e.email}`}
          empty={{ icon: <ClipboardList className="size-6" aria-hidden />, title: 'Nobody yet', body: 'Sign-ups from the landing page appear here.' }}
          columns={[
            { key: 'name', header: 'Name', render: (e) => <span className="text-ink">{e.name}</span> },
            { key: 'contact', header: 'Contact', render: (e) => <span className="font-mono text-[12.5px]">{e.phone ?? e.email}</span> },
            { key: 'holds', header: 'Holds dollars', render: (e) => humanize(e.holdsDollars), hideOnMobile: true },
            { key: 'source', header: 'Source', render: (e) => e.source ?? <span className="text-subtle">direct</span>, hideOnMobile: true },
            { key: 'when', header: 'Joined', align: 'right', render: (e) => <span className="text-[13px] text-muted">{timeAgo(e.createdAt)}</span> },
          ]}
        />
      </Card>
    </>
  );
}
