import { addDecimal, ledgerApi, type Transaction } from '@damp/web-shared/api';
import { isOutgoing } from './amounts';
import { toBase, type RateMap } from './portfolio';

/** Skipped: they never moved (or no longer move) money. PENDING/POSTED/COMPLETED count. */
const DEAD = new Set(['FAILED', 'REJECTED', 'CANCELLED', 'VOID']);
/**
 * Moves within the user's own money: a hold parks funds in the shared on-hold account (not an own wallet), a reversal undoes a tx already skipped via `reversed`,
 * and USD-X issue/redeem and chain bridge legs post the two sides of one own-money swap as separate transactions.
 */
const NOT_FLOW = new Set(['FUNDS_HOLD', 'FUNDS_RELEASE', 'REVERSAL', 'FX_CONVERSION', 'USDX_ISSUE', 'USDX_REDEEM', 'CHAIN_BRIDGE_IN', 'CHAIN_BRIDGE_OUT', 'BRIDGE_COMPENSATE']);
const DAY = 86_400_000;
const PAGE_LIMIT = 200;
const MAX_PAGES = 5;
const WINDOW_DAYS = 90;

export type CashFlowRange = 7 | 30 | 90;

export interface Bucket {
  /** ISO date (UTC) of the first day the bucket covers. */
  start: string;
  in: string;
  out: string;
}

export interface CashFlow {
  buckets: Bucket[];
  totalIn: string;
  totalOut: string;
  net: string;
  /** Currencies skipped because the rate board has no price. */
  unpriced: string[];
  /** Transactions that counted (not internal, reversed or failed). */
  count: number;
}

const dayOf = (iso: string) => Math.floor(new Date(iso).getTime() / DAY);
const abs = (v: string) => v.replace(/^-/, '');

/**
 * Money in/out of the user's own wallets over the last `days` (UTC days, today
 * included), in `base`. Weekly buckets for 90d, daily otherwise. A tx with
 * both a debit and a credit on own wallets (transfer between own wallets,
 * conversion) is internal and counts as neither.
 */
export function cashFlow(txs: Transaction[], own: ReadonlySet<string>, rates: RateMap, base: string, days: CashFlowRange, now = new Date()): CashFlow {
  const size = days === 90 ? 7 : 1;
  const n = Math.ceil(days / size);
  const today = Math.floor(now.getTime() / DAY);
  const buckets: Bucket[] = Array.from({ length: n }, (_, i) => {
    const startDay = Math.max(today - (n - 1 - i) * size - (size - 1), today - days + 1);
    return { start: new Date(startDay * DAY).toISOString().slice(0, 10), in: '0', out: '0' };
  });
  const unpriced = new Set<string>();
  let count = 0;

  for (const tx of txs) {
    if (tx.reversed || DEAD.has(tx.status.toUpperCase()) || NOT_FLOW.has(tx.type.toUpperCase())) continue;
    const diff = today - dayOf(tx.valueDate || tx.createdAt);
    if (!(diff >= 0 && diff < days)) continue;
    const legs = tx.entries.filter((e) => own.has(e.accountId));
    const outs = legs.filter((e) => isOutgoing(e.amount, e.direction));
    if (!legs.length || (outs.length > 0 && outs.length < legs.length)) continue; // none of mine, or internal
    const bucket = buckets[n - 1 - Math.floor(diff / size)];
    const key = outs.length ? 'out' : 'in';
    let counted = false;
    for (const e of legs) {
      const v = toBase(abs(e.amount.amount), e.amount.currency || e.currency, rates, base);
      if (v === null) unpriced.add(e.amount.currency || e.currency);
      else {
        bucket[key] = addDecimal(bucket[key], v);
        counted = true;
      }
    }
    if (counted) count++;
  }

  const totalIn = buckets.reduce((a, b) => addDecimal(a, b.in), '0');
  const totalOut = buckets.reduce((a, b) => addDecimal(a, b.out), '0');
  return { buckets, totalIn, totalOut, net: addDecimal(totalIn, `-${totalOut}`), unpriced: [...unpriced], count };
}

/**
 * The last 90 days of the user's transactions, newest first.
 * shortcut: client-side aggregation over at most 5 pages of 200, upgrade to a bff /dashboard/summary endpoint when users exceed ~1000 tx/quarter
 */
export async function fetchRecentTransactions(now = new Date()): Promise<Transaction[]> {
  const cutoff = now.getTime() - WINDOW_DAYS * DAY;
  const all: Transaction[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await ledgerApi.transactions({ limit: PAGE_LIMIT, cursor });
    all.push(...res.transactions);
    const oldest = res.transactions[res.transactions.length - 1];
    if (!res.nextCursor || !oldest || new Date(oldest.valueDate || oldest.createdAt).getTime() < cutoff) break;
    cursor = res.nextCursor;
  }
  return all;
}
