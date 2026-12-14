import { Link } from 'react-router-dom';
import { CalendarClock, FileText } from 'lucide-react';
import { apiErrorMessage } from '@damp/web-shared/api';
import type { Invoice, ScheduledPayment } from '@damp/web-shared/api/payments';
import { formatDate, type AsyncState } from '@damp/web-shared/lib';
import { Card, CardHeader, EmptyState, ErrorState, SkeletonRows } from '@damp/web-shared/ui';
import { upcomingItems } from '../lib/upcoming';
import { useBalancesHidden } from '../lib/balancesVisibility';

export default function UpcomingCard({ scheduled, invoices, onRetry }: { scheduled: AsyncState<ScheduledPayment[]>; invoices: AsyncState<Invoice[]>; onRetry: () => void }) {
  const hidden = useBalancesHidden();
  const error = scheduled.error || invoices.error;
  const items = upcomingItems(scheduled.data ?? [], invoices.data ?? []).slice(0, 5);
  return (
    <Card>
      <CardHeader title="Upcoming & to-do" description="Scheduled payments and invoices waiting on you." />
      {scheduled.loading || invoices.loading ? (
        <SkeletonRows rows={3} />
      ) : error ? (
        <ErrorState message={apiErrorMessage(error)} onRetry={onRetry} />
      ) : !items.length ? (
        <EmptyState icon={<CalendarClock className="size-6" aria-hidden />} title="Nothing coming up">
          Scheduled payments and invoices to pay will appear here.
        </EmptyState>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {items.map((i) => (
            <li key={i.id}>
              <Link to={i.to} className="flex items-center gap-3 rounded-[14px] px-2 py-2.5 no-underline hover:bg-canvas">
                {i.kind === 'scheduled' ? <CalendarClock className="size-5 shrink-0 text-muted" aria-hidden /> : <FileText className="size-5 shrink-0 text-muted" aria-hidden />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-ink">{i.title}</span>
                  <span className="block text-xs text-muted">
                    {i.kind === 'scheduled' ? 'Scheduled' : i.kind === 'request' ? 'Request to pay' : 'Invoice to pay'} · {i.at ? formatDate(i.at) : 'No date'}
                  </span>
                </span>
                <span className="font-mono text-[13px] font-semibold tabular-nums text-navy">{hidden ? '••••••' : i.amount}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
