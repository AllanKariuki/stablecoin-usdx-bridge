import { Link } from 'react-router-dom';
import { Landmark } from 'lucide-react';
import { apiErrorMessage, loansApi, OPEN_LOAN_STATUSES } from '@damp/web-shared/api';
import { useAsync } from '@damp/web-shared/lib';
import { Card, CardHeader, EmptyState, ErrorState, Skeleton, StatusBadge } from '@damp/web-shared/ui';

/** Open loans on the "My loans" tab, everything else under History. */
export default function LoansList({ closed }: { closed: boolean }) {
  const loans = useAsync(() => loansApi.list(), []);
  const rows = loans.data?.filter((l) => OPEN_LOAN_STATUSES.includes(l.status) !== closed);
  return (
    <Card>
      <CardHeader title={closed ? 'Loan history' : 'My loans'} />
      {loans.error ? (
        <ErrorState message={apiErrorMessage(loans.error)} onRetry={loans.reload} />
      ) : !rows ? (
        <Skeleton className="h-32 w-full" />
      ) : rows.length === 0 ? (
        <EmptyState icon={<Landmark className="size-6" aria-hidden />} title={closed ? 'No closed loans' : 'No loans yet'}>
          {closed ? 'Repaid, declined and cancelled loans appear here.' : 'Apply for a loan to get started.'}
        </EmptyState>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {rows.map((l) => (
            <li key={l.id}>
              <Link to={`/loans/${encodeURIComponent(l.id)}`} className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line p-4 no-underline">
                <span>
                  <span className="block font-semibold text-ink">{l.productName}</span>
                  <span className="block text-sm tabular-nums text-muted">
                    {l.currency} {l.principal} · {l.termMonths} months
                    {l.status === 'DISBURSED' && ` · ${l.currency} ${l.outstandingPrincipal} outstanding`}
                  </span>
                  {l.nextDue && (
                    <span className="block text-sm tabular-nums text-muted">Next: {l.currency} {l.nextDue.amount} due {l.nextDue.dueDate}</span>
                  )}
                </span>
                <StatusBadge status={l.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
