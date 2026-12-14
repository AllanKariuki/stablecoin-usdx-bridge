import { useMemo } from 'react';
import type { Wallet } from '@damp/web-shared/api';
import { addDecimal, divDecimal, mulDecimal } from '@damp/web-shared/api';
import { Card, CardHeader, Skeleton } from '@damp/web-shared/ui';
import { toBase, type RateMap } from '../lib/portfolio';
import CategoryDonut from './CategoryDonut';

/** Each currency's total value in the display currency, as donut slices; unpriced currencies are left out and noted. */
export default function HoldingsCard({ wallets, loading, rates, base, currency, hidden }: { wallets: Wallet[]; loading: boolean; rates: RateMap; base: string; currency: string; hidden: boolean }) {
  const { rows, pct, missing } = useMemo(() => {
    const totals = new Map<string, string>();
    const missing = new Set<string>();
    for (const w of wallets) {
      const v = toBase(w.balance.amount, w.currency, rates, base);
      if (v === null) missing.add(w.currency);
      else totals.set(w.currency, addDecimal(totals.get(w.currency) ?? '0', v));
    }
    const live = [...totals].filter(([, v]) => !v.startsWith('-') && !/^0*\.?0*$/.test(v));
    const sum = live.reduce((a, [, v]) => addDecimal(a, v), '0');
    const rows = live.sort((a, b) => Number(b[1]) - Number(a[1])).map(([category, amount]) => ({ category, amount }));
    const pct = new Map(rows.map((r) => [r.category, divDecimal(mulDecimal(r.amount, '100'), sum, 0)]));
    return { rows, pct, missing: [...missing] };
  }, [wallets, rates, base]);

  return (
    <Card className="h-full">
      <CardHeader title="Where your money is" description={`Share of your total, valued in ${currency}.`} />
      {loading ? (
        <Skeleton className="h-44 w-full" />
      ) : hidden ? (
        <p className="text-sm text-muted">Balances hidden</p>
      ) : (
        <CategoryDonut rows={rows} currency={currency} label={(c) => `${c} · ${pct.get(c)}%`} empty="No balances to show yet." />
      )}
      {!loading && !hidden && missing.length > 0 && <p className="mt-3 text-xs text-muted">Left out, no price available: {missing.join(', ')}.</p>}
    </Card>
  );
}
