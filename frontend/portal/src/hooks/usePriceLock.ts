import { useCallback, useEffect, useState } from 'react';
import { apiErrorMessage } from '@damp/web-shared/api';
import { paymentsApi, type PriceLock } from '@damp/web-shared/api/payments';

/**
 * The reference-rate price of an invoice in an alternative currency, locked
 * server-side for about two minutes. Locks once when the currency is chosen,
 * counts down, and goes `expired` at zero rather than silently re-pricing under
 * the payer — a new price is `refresh()`, their call.
 */
export function usePriceLock(invoiceId: string | null, currency: string | null) {
  const [lock, setLock] = useState<PriceLock | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const request = useCallback(() => {
    let live = true;
    setLock(null);
    setError(null);
    if (!invoiceId || !currency) {
      setLoading(false);
      return () => undefined;
    }
    setLoading(true);
    paymentsApi
      .priceLock(invoiceId, currency)
      .then((next) => live && (setLock(next), setNow(Date.now())))
      .catch((err) => live && setError(apiErrorMessage(err)))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [invoiceId, currency]);

  const [attempt, setAttempt] = useState(0);
  useEffect(() => request(), [request, attempt]);

  const expiresAt = lock ? new Date(lock.expiresAt).getTime() : null;
  useEffect(() => {
    if (expiresAt === null) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [expiresAt]);

  const secondsLeft = expiresAt === null ? null : Math.max(0, Math.ceil((expiresAt - now) / 1000));
  return { lock, loading, error, secondsLeft, expired: secondsLeft === 0, refresh: () => setAttempt((n) => n + 1) };
}
