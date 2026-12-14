import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownLeft, ArrowDownRight, ArrowUpRight, CalendarClock, Scale } from 'lucide-react';
import { apiErrorMessage } from '@damp/web-shared/api';
import type { Invoice, ScheduledPayment } from '@damp/web-shared/api/payments';
import { formatDate, type AsyncState } from '@damp/web-shared/lib';
import { Button, Skeleton } from '@damp/web-shared/ui';
import type { CashFlow } from '../lib/cashflow';
import { formatMoney } from '../lib/portfolio';
import { upcomingItems, upcomingSummary } from '../lib/upcoming';

const MASK = '••••••';

/** Navy gradient tile, the same treatment the old "Pay with anything" hero used. */
function Tile({ label, icon, loading, children, sub }: { label: string; icon: ReactNode; loading?: boolean; children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="relative overflow-hidden rounded-card bg-gradient-to-br from-navy via-[#0E2463] to-[#1463D6] p-5 text-white shadow-card">
      <div aria-hidden className="pointer-events-none absolute inset-0" style={{ backgroundImage: 'radial-gradient(rgba(255,255,255,0.08) 1px, transparent 1px)', backgroundSize: '22px 22px' }} />
      <div className="relative">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-on-navy-muted">{label}</p>
          <span aria-hidden className="grid size-8 place-items-center rounded-full bg-white/10 text-cyan">{icon}</span>
        </div>
        {loading ? (
          <Skeleton className="mt-2 h-7 w-28 opacity-30" />
        ) : (
          <>
            <p className="mt-1 font-mono text-xl font-extrabold tabular-nums tracking-tight text-white">{children}</p>
            {sub && <p className="mt-0.5 text-xs text-on-navy-muted">{sub}</p>}
          </>
        )}
      </div>
    </div>
  );
}

export default function KpiTiles({
  flow, loading, error, onRetry, currency, hidden, scheduled, invoices, onRetryUpcoming,
}: {
  flow: CashFlow | undefined;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  currency: string;
  hidden: boolean;
  scheduled: AsyncState<ScheduledPayment[]>;
  invoices: AsyncState<Invoice[]>;
  onRetryUpcoming: () => void;
}) {
  const money = (v: string) => (hidden ? MASK : formatMoney(v, currency));
  const up = flow ? !flow.net.startsWith('-') : true;
  const net = flow && (hidden ? MASK : `${up ? '+' : '−'}${formatMoney(flow.net.replace(/^-/, ''), currency)}`);
  const flowFailed = Boolean(error) && !loading;
  const upcomingErr = scheduled.error || invoices.error;
  const summary = upcomingSummary(upcomingItems(scheduled.data ?? [], invoices.data ?? []));

  const failed = (
    <span className="flex items-center gap-2 font-sans text-sm font-normal text-on-navy-muted">
      Unavailable
      <Button variant="ghost" size="sm" className="text-white hover:bg-white/10" onClick={onRetry}>Retry</Button>
    </span>
  );

  return (
    <section aria-label="Key figures" className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Tile label="Money in · 30d" icon={<ArrowDownLeft className="size-4" />} loading={loading} sub={flowFailed ? apiErrorMessage(error) : undefined}>
        {flow ? money(flow.totalIn) : failed}
      </Tile>
      <Tile label="Money out · 30d" icon={<ArrowUpRight className="size-4" />} loading={loading}>
        {flow ? money(flow.totalOut) : failed}
      </Tile>
      <Tile label="Net · 30d" icon={<Scale className="size-4" />} loading={loading}>
        {flow ? (
          <span className={`inline-flex items-center gap-1 ${hidden ? '' : up ? 'text-cyan' : 'text-warn-line'}`}>
            {!hidden && (up ? <ArrowUpRight className="size-5" aria-hidden /> : <ArrowDownRight className="size-5" aria-hidden />)}
            {net}
            {!hidden && <span className="sr-only">{up ? '(up)' : '(down)'}</span>}
          </span>
        ) : (
          failed
        )}
      </Tile>
      <Tile
        label="Upcoming"
        icon={<CalendarClock className="size-4" />}
        loading={scheduled.loading || invoices.loading}
        sub={upcomingErr ? undefined : summary.next ? `Next due ${formatDate(summary.next)}` : 'Nothing due soon'}
      >
        {upcomingErr ? (
          <span className="flex items-center gap-2 font-sans text-sm font-normal text-on-navy-muted">
            Unavailable
            <Button variant="ghost" size="sm" className="text-white hover:bg-white/10" onClick={onRetryUpcoming}>Retry</Button>
          </span>
        ) : (
          <Link to="/payments/scheduled" className="text-white no-underline hover:underline">
            {summary.count}
          </Link>
        )}
      </Tile>
    </section>
  );
}
