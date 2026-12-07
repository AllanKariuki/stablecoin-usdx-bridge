import { useState } from 'react';
import { Landmark } from 'lucide-react';
import { apiErrorMessage } from '@damp/web-shared/api';
import { loansApi, type Loan } from '@damp/web-shared/api/loans';
import { formatDateTime, useAsync } from '@damp/web-shared/lib';
import { Button, Card, ConfirmDialog, DataTable, PageHeader } from '@damp/web-shared/ui';
import { ListToolbar, SummaryStrip } from '../../components/ListToolbar';
import { PAGE_SIZES, useSearch } from '../../list';

type Action = { kind: 'approve' | 'decline'; loan: Loan };

/** Loan applications waiting for a decision. Above the dual-approval threshold a second, different underwriter is needed. */
export default function Underwriting() {
  const queue = useAsync(() => loansApi.review('APPLIED'), []);
  const search = useSearch(queue.data, (l) => [l.id, l.productName, l.currency]);
  const [action, setAction] = useState<Action | null>(null);
  const rows = queue.data ?? [];

  const run = async (a: Action, note: string) => {
    try {
      if (a.kind === 'approve') await loansApi.approve(a.loan.id);
      else await loansApi.decline(a.loan.id, note);
    } catch (err) {
      throw new Error(apiErrorMessage(err));
    }
    queue.reload();
  };

  return (
    <>
      <PageHeader eyebrow="Compliance" title="Underwriting" description="Loan applications waiting for a credit decision. Approving pays the borrower out immediately." />
      <SummaryStrip
        loading={queue.loading}
        items={[
          { label: 'Waiting for a decision', value: rows.length, tone: 'action' },
          { label: 'Needs two approvals', value: rows.filter((l) => l.approvalsRequired > 1).length, tone: 'warn' },
        ]}
      />
      <Card className="reveal">
        <ListToolbar search={{ value: search.query, onChange: search.setQuery, placeholder: 'Search product, currency or loan id' }} />
        <DataTable
          caption="Loan applications"
          rows={search.filtered}
          pageSize={10}
          pageSizeOptions={PAGE_SIZES}
          resetKey={search.query}
          loading={queue.loading}
          error={queue.error ? apiErrorMessage(queue.error) : undefined}
          onRetry={queue.reload}
          rowKey={(l) => l.id}
          empty={{ icon: <Landmark className="size-6" aria-hidden />, title: 'Queue is clear', body: 'No loan applications are waiting.' }}
          columns={[
            { key: 'product', header: 'Product', render: (l) => <span className="font-semibold text-ink">{l.productName}</span> },
            { key: 'amount', header: 'Amount', render: (l) => <span className="tabular-nums">{l.currency} {l.principal}</span> },
            { key: 'term', header: 'Term', hideOnMobile: true, render: (l) => `${l.termMonths} months` },
            { key: 'score', header: 'Score', render: (l) => <span className="font-mono tabular-nums">{l.scoreAtApplication}</span> },
            { key: 'applied', header: 'Applied', hideOnMobile: true, render: (l) => <span className="text-[13px] text-muted">{formatDateTime(l.createdAt)}</span> },
            { key: 'approvals', header: 'Approvals', render: (l) => `${l.approvals} of ${l.approvalsRequired} approvals` },
            {
              key: 'actions',
              header: <span className="sr-only">Actions</span>,
              align: 'right',
              render: (l) => (
                <div className="flex justify-end gap-1">
                  <Button size="sm" onClick={() => setAction({ kind: 'approve', loan: l })}>Approve</Button>
                  <Button size="sm" variant="ghost" onClick={() => setAction({ kind: 'decline', loan: l })}>Decline</Button>
                </div>
              ),
            },
          ]}
        />
      </Card>

      <ConfirmDialog
        open={action !== null}
        onClose={() => setAction(null)}
        title={action ? `${action.kind === 'approve' ? 'Approve' : 'Decline'} ${action.loan.currency} ${action.loan.principal} ${action.loan.productName}?` : ''}
        confirmLabel={action?.kind === 'approve' ? 'Approve' : 'Decline'}
        variant={action?.kind === 'approve' ? 'primary' : 'warn'}
        requireReason={action?.kind === 'decline'}
        reasonLabel="Note to the applicant"
        consequence={
          action?.kind === 'approve'
            ? action.loan.approvals + 1 < action.loan.approvalsRequired
              ? 'This is the first of two approvals; a different underwriter must give the second before the loan is paid out.'
              : 'The loan is paid into the borrower’s wallet immediately.'
            : 'The application is closed. The note is shown to the applicant.'
        }
        onConfirm={(note) => run(action!, note)}
      />
    </>
  );
}
