import { get, http } from './client';
import type { Money } from './money';
import { getConfig } from '../config';
import { paymentsPublicBase } from './payments';

/**
 * The pre-licence surfaces. The two public calls are deliberately NOT behind
 * the gateway (visitors have no token), so they go straight to the owning
 * service's public origin, like resolvePaymentLink.
 */
export const HOLDS_DOLLARS_OPTIONS = [
  { value: 'YES_USDT', label: 'Yes, I hold or buy USDT / crypto dollars' },
  { value: 'YES_FREELANCE', label: 'Yes, I get paid in dollars for freelance or remote work' },
  { value: 'YES_FAMILY_ABROAD', label: 'Yes, family abroad sends me dollars' },
  { value: 'NO', label: 'No, not yet' },
] as const;
export type HoldsDollars = (typeof HOLDS_DOLLARS_OPTIONS)[number]['value'];

export interface WaitlistSignup {
  name: string;
  phone?: string;
  email?: string;
  holdsDollars: HoldsDollars;
  source?: string;
  consent: boolean;
  /** Honeypot: real people never see it, so it is always empty from them. */
  website?: string;
}

const trim = (url: string) => url.replace(/\/$/, '');

export async function joinWaitlist(input: WaitlistSignup): Promise<void> {
  const response = await fetch(`${trim(getConfig().VITE_NOTIFICATIONS_PUBLIC_URL)}/public/waitlist`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (response.status === 429) throw new Error('Too many sign-ups from this connection. Try again in a minute.');
  if (response.status === 400) throw new Error('Please check your details and try again.');
  if (!response.ok) throw new Error('We couldn’t save that just now. Try again in a moment.');
}

export type PublicReserves =
  | { status: 'UNDER_REVIEW'; asOf: string; message: string }
  | {
      status: 'OK';
      asOf: string;
      currencies: Array<{ currency: string; reserve: Money; asOf: string; reconciliation: string; healthy: boolean }>;
    };

export async function fetchPublicReserves(): Promise<PublicReserves> {
  const response = await fetch(`${trim(getConfig().VITE_RMS_PUBLIC_URL)}/public/reserves`);
  if (!response.ok) throw new Error('We couldn’t load the reserves just now. Try again in a moment.');
  return response.json();
}

/** services/payments' GET /public/withdrawal-stats: how M-Pesa withdrawals did over the last `windowDays`. */
export interface WithdrawalStats {
  windowDays: number;
  count: number;
  /** Median seconds from request to arrival over the settled ones; null before any settled. */
  medianSeconds: number | null;
  /** Share (0..1) of the withdrawals that missed the promise and were paid out for it. */
  promisePayoutShare: number;
}

export async function fetchWithdrawalStats(): Promise<WithdrawalStats> {
  const response = await fetch(`${paymentsPublicBase()}/public/withdrawal-stats`);
  if (!response.ok) throw new Error('We couldn’t load the withdrawal figures just now.');
  return response.json();
}

/** Staff export, via the gateway (admin:users:manage). */
export interface WaitlistEntry {
  name: string;
  phone: string | null;
  email: string | null;
  holdsDollars: HoldsDollars;
  source: string | null;
  createdAt: string;
}

export const waitlistApi = {
  list: () => get<{ entries: WaitlistEntry[] }>('/waitlist', { format: 'json' }).then((r) => r.entries),
  /** Fetched with the bearer token (a plain link can't carry it), then handed to the browser as a download. */
  async downloadCsv() {
    const res = await http.get<Blob>('/waitlist', { params: { format: 'csv' }, responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'waitlist.csv';
    a.click();
    URL.revokeObjectURL(url);
  },
};
