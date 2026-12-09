import { Button, Callout } from '@damp/web-shared/ui';
import type { usePriceLock } from '../hooks/usePriceLock';

/**
 * What paying an invoice in one of its alternative currencies costs. It is a
 * reference rate, not a conversion: the issuer is paid in this currency and no
 * spread applies.
 */
export default function PriceLockCard({ state }: { state: ReturnType<typeof usePriceLock> }) {
  const { lock, loading, error, secondsLeft, expired, refresh } = state;
  if (error) {
    return (
      <Callout tone="danger" title="Couldn’t lock a price">
        {error}{' '}
        <button type="button" className="font-semibold underline" onClick={refresh}>
          Try again
        </button>
      </Callout>
    );
  }
  if (!lock) return loading ? <p className="text-xs text-muted">Locking a price…</p> : null;

  const mins = Math.floor((secondsLeft ?? 0) / 60);
  const secs = String((secondsLeft ?? 0) % 60).padStart(2, '0');
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-line bg-canvas p-3.5 text-[13px]">
      <p className="font-mono text-base font-bold tabular-nums text-navy">
        Pay {lock.amount.amount} {lock.amount.currency} <span className="font-sans text-xs font-medium text-muted">(rate locked for 2 min)</span>
      </p>
      <div className="flex items-center justify-between gap-3 text-xs text-muted">
        <span aria-live="polite">{expired ? 'This price has expired.' : `Price valid for ${mins}:${secs}`}</span>
        <Button size="sm" variant="secondary" onClick={refresh} loading={loading}>
          Refresh price
        </Button>
      </div>
    </div>
  );
}
