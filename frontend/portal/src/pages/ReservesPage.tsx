import { Link } from 'react-router-dom';
import { Landmark, Timer } from 'lucide-react';
import { fetchPublicReserves, fetchWithdrawalStats } from '@damp/web-shared/api/launch';
import { formatDate, useAsync } from '@damp/web-shared/lib';
import { Badge, Callout, Card, ErrorState, Logo, SkeletonRows } from '@damp/web-shared/ui';

/**
 * "See the dollars". No sign-in: the figures come from services/rms's latest
 * published attestation. While reconciliation has an open break rms sends no
 * balances at all, and this page says so rather than showing a stale number.
 */
export default function ReservesPage() {
  const reserves = useAsync(fetchPublicReserves, []);
  const data = reserves.data;
  // Secondary to the reserves: if it can't load, the panel is simply absent.
  const withdrawals = useAsync(fetchWithdrawalStats, []).data;

  return (
    <div className="flex min-h-dvh flex-col gap-3.5 bg-shell p-3 sm:p-4">
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 py-8">
        <Link to="/" className="no-underline" aria-label="DAMP home">
          <Logo size={40} />
        </Link>
        <div className="flex flex-col gap-3">
          <h1 className="m-0 text-[36px] font-extrabold leading-[1.05] tracking-[-0.035em] text-navy sm:text-[48px]">See the dollars</h1>
          <p className="m-0 max-w-xl text-[16.5px] leading-relaxed text-muted">
            These are the dollars held for customers, taken from our latest published attestation and checked against the bank and the ledger. If the check
            ever finds a difference, we stop publishing numbers until it is resolved.
          </p>
        </div>

        {reserves.loading && <SkeletonRows rows={3} />}
        {reserves.error != null && <ErrorState message="We couldn’t load the reserves just now." onRetry={reserves.reload} />}
        {data?.status === 'UNDER_REVIEW' && (
          <Callout tone="warn" title="Under review">
            {data.message}
          </Callout>
        )}
        {data?.status === 'OK' && data.currencies.length === 0 && <Callout tone="info">The first attestation has not been published yet.</Callout>}
        {data?.status === 'OK' &&
          data.currencies.map((c) => (
            <Card key={c.currency} className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-sm font-bold text-navy">
                  <Landmark className="size-4 text-action" aria-hidden />
                  {c.currency} held in reserve
                </span>
                <Badge tone={c.healthy ? 'cyan' : 'warn'}>{c.healthy ? 'Reconciled' : 'Not yet reconciled'}</Badge>
              </div>
              <span className="text-[34px] font-extrabold tracking-tight text-navy">{c.reserve.display}</span>
              <span className="text-xs text-muted">As of {formatDate(c.asOf)}</span>
            </Card>
          ))}

        {withdrawals && withdrawals.count > 0 && (
          <Card className="flex flex-col gap-3" aria-label="Withdrawals, last 7 days">
            <span className="flex items-center gap-2 text-sm font-bold text-navy">
              <Timer className="size-4 text-action" aria-hidden />
              Withdrawals to M-Pesa, last {withdrawals.windowDays} days
            </span>
            <dl className="m-0 grid grid-cols-3 gap-3">
              <Stat label="Median time to arrive" value={withdrawals.medianSeconds === null ? '—' : `${Math.max(1, Math.round(withdrawals.medianSeconds / 60))} min`} />
              <Stat label="Withdrawals" value={String(withdrawals.count)} />
              <Stat label="Paid under the promise" value={`${Math.round(withdrawals.promisePayoutShare * 100)}%`} />
            </dl>
            <span className="text-xs text-muted">
              If a withdrawal to M-Pesa takes longer than 30 minutes, we refund the fee and add KSh 100. The last figure is how often that happened.
            </span>
          </Card>
        )}

        <p className="m-0 text-[13px] leading-relaxed text-subtle">
          What the numbers mean: the reserve is the cash our custodian bank holds against customer balances on the date shown. Reconciled means the bank’s
          statement, our ledger and customer balances were compared and agreed.
        </p>
      </main>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1">
      <dd className="m-0 text-[28px] font-extrabold tracking-tight text-navy">{value}</dd>
      <dt className="text-xs text-muted">{label}</dt>
    </div>
  );
}
