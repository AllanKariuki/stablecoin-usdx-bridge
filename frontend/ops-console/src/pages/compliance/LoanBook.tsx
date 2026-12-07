import { useState } from 'react';
import { Landmark } from 'lucide-react';
import { apiErrorMessage } from '@damp/web-shared/api';
import { loansApi, type Loan } from '@damp/web-shared/api/loans';
import { useAsync } from '@damp/web-shared/lib';
import { Button, Card, ConfirmDialog, DataTable, PageHeader, StatusBadge } from '@damp/web-shared/ui';
import { SummaryStrip } from '../../components/ListToolbar';
import { PAGE_SIZES } from '../../list';

/** The lending book: count and outstanding principal by status and currency, and the loans with overdue installments. */
export default function LoanBook() {
  const book = useAsync(() => loansApi.book(), []);
  const [writeOff, setWriteOff] = useState<Loan | null>(null);
  const data = book.data;
  const active = data?.byStatus.filter((r) => r.status === 'DISBURSED') ?? [];

  return (
    <>
      <PageHeader eyebrow="Compliance" title="Loan book" description="Outstanding principal across live loans, and the borrowers who are behind." />
      <SummaryStrip
        loading={book.loading}
        items={[
          { label: 'Active loans', value: active.reduce((n, r) => n + r.count, 0), tone: 'action' },
          { label: 'With overdue installments', value: data?.overdueCount ?? 0, tone: 'warn' },
          { label: 'Defaulted', value: data?.byStatus.filter((r) => r.status === 'DEFAULTED').reduce((n, r) => n + r.count, 0) ?? 0, tone: 'cyan' },
        ]}
      />
      <Card className="reveal mb-4">
        <DataTable
          caption="Loans by status"
          rows={data?.byStatus ?? []}
          pageSize={10}
          pageSizeOptions={PAGE_SIZES}
          loading={book.loading}
          error={book.error ? apiErrorMessage(book.error) : undefined}
          onRetry={book.reload}
          rowKey={(r) => `${r.status}|${r.currency}`}
          empty={{ icon: <Landmark className="size-6" aria-hidden />, title: 'No loans yet', body: 'Nothing has been lent.' }}
          columns={[
            { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
            { key: 'ccy', header: 'Currency', render: (r) => r.currency },
            { key: 'count', header: 'Loans', align: 'right', render: (r) => <span className="tabular-nums">{r.count}</span> },
            { key: 'out', header: 'Outstanding principal', align: 'right', render: (r) => <span className="tabular-nums">{r.outstanding}</span> },
          ]}
        />
      </Card>
      <Card className="reveal">
        <DataTable
          caption="Overdue loans"
          rows={data?.overdue ?? []}
          pageSize={10}
          pageSizeOptions={PAGE_SIZES}
          loading={book.loading}
          rowKey={(l) => l.id}
          empty={{ icon: <Landmark className="size-6" aria-hidden />, title: 'Nobody is behind', body: 'No loan has an overdue installment.' }}
          columns={[
            { key: 'product', header: 'Loan', render: (l) => <span className="font-semibold text-ink">{l.productName}</span> },
            { key: 'out', header: 'Outstanding', render: (l) => <span className="tabular-nums">{l.currency} {l.outstandingPrincipal}</span> },
            { key: 'n', header: 'Overdue', render: (l) => `${l.overdueInstallments} installment${l.overdueInstallments === 1 ? '' : 's'}` },
            { key: 'since', header: 'Oldest due', hideOnMobile: true, render: (l) => l.oldestDueDate },
            { key: 'status', header: 'Status', render: (l) => <StatusBadge status={l.status} /> },
            {
              key: 'actions',
              header: <span className="sr-only">Actions</span>,
              align: 'right',
              render: (l) => l.status === 'DEFAULTED' && <Button size="sm" variant="ghost" onClick={() => setWriteOff(l)}>Write off</Button>,
            },
          ]}
        />
      </Card>

      <ConfirmDialog
        open={writeOff !== null}
        onClose={() => setWriteOff(null)}
        title={writeOff ? `Write off ${writeOff.currency} ${writeOff.outstandingPrincipal}?` : ''}
        confirmLabel="Write off"
        variant="warn"
        consequence="The outstanding principal is booked as a loss in the ledger. This cannot be undone."
        onConfirm={async () => {
          try {
            await loansApi.writeOff(writeOff!.id);
          } catch (err) {
            throw new Error(apiErrorMessage(err));
          }
          book.reload();
        }}
      />
    </>
  );
}
