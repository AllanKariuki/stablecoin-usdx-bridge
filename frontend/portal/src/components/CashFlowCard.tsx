import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Table2 } from 'lucide-react';
import { apiErrorMessage, type Transaction } from '@damp/web-shared/api';
import { formatDate, type AsyncState } from '@damp/web-shared/lib';
import { Button, Card, CardHeader, DataTable, EmptyState, ErrorState, Skeleton } from '@damp/web-shared/ui';
import { cashFlow, type CashFlowRange } from '../lib/cashflow';
import { formatMoney, type RateMap } from '../lib/portfolio';

const RANGES: CashFlowRange[] = [7, 30, 90];
const IN = '#0E9F8E';
const OUT = '#D97706';

export default function CashFlowCard({ txs, ownIds, rates, base, currency, hidden }: { txs: AsyncState<Transaction[]>; ownIds: ReadonlySet<string>; rates: RateMap; base: string; currency: string; hidden: boolean }) {
  const [range, setRange] = useState<CashFlowRange>(30);
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const flow = useMemo(() => (txs.data ? cashFlow(txs.data, ownIds, rates, base, range) : undefined), [txs.data, ownIds, rates, base, range]);
  const weekly = range === 90;
  // Number only for plotting; the table and tooltip show exact strings.
  const data = (flow?.buckets ?? []).map((b) => ({ ...b, inN: Number(b.in), outN: Number(b.out) }));

  return (
    <Card className="flex h-full flex-col">
      <CardHeader
        title="Cash flow"
        description={`Money in and out of your wallets, ${weekly ? 'by week' : 'by day'}, in ${currency}.`}
        actions={
          <Button variant="ghost" size="sm" icon={<Table2 className="size-4" aria-hidden />} aria-pressed={view === 'table'} onClick={() => setView((v) => (v === 'chart' ? 'table' : 'chart'))}>
            {view === 'chart' ? 'View as table' : 'View as chart'}
          </Button>
        }
      />
      <div role="group" aria-label="Cash flow range" className="mb-4 flex flex-wrap gap-1">
        {RANGES.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={range === r}
            onClick={() => setRange(r)}
            className={range === r ? 'min-h-9 cursor-pointer rounded-[9px] bg-navy px-3 text-[13px] font-semibold text-white' : 'min-h-9 cursor-pointer rounded-[9px] px-3 text-[13px] font-semibold text-neutral-ink hover:bg-neutral-tint'}
          >
            {r}d
          </button>
        ))}
      </div>

      {txs.loading && !txs.data ? (
        <Skeleton className="h-60 w-full" />
      ) : txs.error ? (
        <ErrorState message={apiErrorMessage(txs.error)} onRetry={txs.reload} />
      ) : !flow || flow.count === 0 ? (
        <EmptyState title="No money moved in this period" className="flex-1">
          Deposits, payments and transfers will chart here.
        </EmptyState>
      ) : hidden ? (
        <p className="flex h-60 items-center justify-center rounded-card bg-canvas text-sm text-muted">Balances hidden</p>
      ) : view === 'table' ? (
        <DataTable
          caption={`Money in and out over the last ${range} days`}
          rows={flow.buckets}
          rowKey={(b) => b.start}
          columns={[
            { key: 'p', header: weekly ? 'Week of' : 'Day', render: (b) => <span className="whitespace-nowrap text-muted">{formatDate(b.start)}</span> },
            { key: 'in', header: 'In', align: 'right', render: (b) => <span className="font-mono text-[12.5px] tabular-nums">{formatMoney(b.in, currency)}</span> },
            { key: 'out', header: 'Out', align: 'right', render: (b) => <span className="font-mono text-[12.5px] tabular-nums">{formatMoney(b.out, currency)}</span> },
          ]}
        />
      ) : (
        <div className="h-60 sm:h-72" role="img" aria-label={`Money in and money out over the last ${range} days`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="#E2E8F2" vertical={false} />
              <XAxis dataKey="start" tickFormatter={(d: string) => formatDate(d).replace(/,? \d{4}$/, '')} tick={{ fill: '#56627A', fontSize: 11 }} axisLine={{ stroke: '#C9D3E3' }} tickLine={false} minTickGap={24} />
              <YAxis tick={{ fill: '#56627A', fontSize: 11 }} axisLine={false} tickLine={false} width={48} />
              <Tooltip formatter={(_v, name, p) => formatMoney((p.payload as { in: string; out: string })[name === 'In' ? 'in' : 'out'], currency)} labelFormatter={(d) => formatDate(String(d))} />
              <Legend wrapperStyle={{ fontSize: 12, fontWeight: 600 }} />
              <Bar dataKey="inN" name="In" fill={IN} radius={[3, 3, 0, 0]} isAnimationActive={false} />
              <Bar dataKey="outN" name="Out" fill={OUT} radius={[3, 3, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      {flow && flow.unpriced.length > 0 && !hidden && <p className="mt-3 text-xs text-muted">Left out, no price available: {flow.unpriced.join(', ')}.</p>}
    </Card>
  );
}
