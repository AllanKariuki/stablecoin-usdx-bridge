import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiErrorMessage, compareDecimal, ratesApi, type HistoryRange, type HistorySeries } from '@damp/web-shared/api';
import { formatDateTime, useAsync } from '@damp/web-shared/lib';
import { Card, CardHeader, EmptyState, ErrorState, KeyValueList, PageHeader, Skeleton } from '@damp/web-shared/ui';
import { NotFoundPage } from '@damp/web-shared/pages';
import OrderTicket from '../components/OrderTicket';
import { useWallets } from '../hooks/useWallets';
import { formatUsd, TRADE_ASSETS as ASSETS } from '../lib/portfolio';
import { ChangeBadge } from './TradePage';

const RANGES: HistoryRange[] = ['1H', '1D', '1W', '1M', '1Y', 'ALL'];

/** The 24h high and low of a 1D series (exact decimal comparison). */
function highLow(series: HistorySeries | undefined) {
  const prices = series?.points.map((p) => p.price) ?? [];
  if (prices.length === 0) return null;
  return {
    high: prices.reduce((a, b) => (compareDecimal(b, a) > 0 ? b : a)),
    low: prices.reduce((a, b) => (compareDecimal(b, a) < 0 ? b : a)),
  };
}

/** One asset: price chart, 24h stats and the order ticket. */
export default function AssetDetailPage() {
  const symbol = (useParams().asset ?? '').toUpperCase();
  const asset = ASSETS.find((a) => a.symbol === symbol);
  const [range, setRange] = useState<HistoryRange>('1M');
  const chart = useAsync(() => ratesApi.history([symbol], range, 'USD'), [symbol, range]);
  const day = useAsync(() => ratesApi.history([symbol], '1D', 'USD'), [symbol]);
  const wallets = useWallets();

  const points = useMemo(() => (chart.data?.series[0]?.points ?? []).map((p) => ({ ts: new Date(p.t).getTime(), price: Number(p.price) })), [chart.data]);
  const daySeries = day.data?.series[0];
  const stats = highLow(daySeries);

  if (!asset) return <NotFoundPage />;
  const last = daySeries?.points[daySeries.points.length - 1]?.price;

  return (
    <>
      <PageHeader eyebrow="Trade" title={`${asset.name} · ${asset.symbol}`} description={last ? formatUsd(last) : undefined} actions={<ChangeBadge pct={daySeries?.change_pct} />} />
      <div className="grid gap-5 lg:grid-cols-[3fr_2fr]">
        <div className="flex flex-col gap-5">
          <Card>
            <CardHeader title="Price" description={`${asset.symbol} in US dollars.`} />
            <div role="group" aria-label="Chart range" className="mb-4 flex flex-wrap gap-1">
              {RANGES.map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={range === r}
                  onClick={() => setRange(r)}
                  className={range === r ? 'min-h-9 cursor-pointer rounded-[9px] bg-navy px-3 text-[13px] font-semibold text-white' : 'min-h-9 cursor-pointer rounded-[9px] px-3 text-[13px] font-semibold text-neutral-ink hover:bg-neutral-tint'}
                >
                  {r}
                </button>
              ))}
            </div>
            {chart.loading && !chart.data ? (
              <Skeleton className="h-60 w-full" />
            ) : chart.error ? (
              <ErrorState message={apiErrorMessage(chart.error)} onRetry={chart.reload} />
            ) : points.length < 2 ? (
              <EmptyState title="No price history yet">The chart fills in as prices are recorded.</EmptyState>
            ) : (
              <div className="h-60 sm:h-72" role="img" aria-label={`${asset.symbol} price over ${range}`}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={points} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                    <CartesianGrid stroke="#E2E8F2" vertical={false} />
                    <XAxis dataKey="ts" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={(ts) => new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(ts))} tick={{ fill: '#56627A', fontSize: 11 }} axisLine={{ stroke: '#C9D3E3' }} tickLine={false} minTickGap={32} />
                    <YAxis domain={['auto', 'auto']} tickFormatter={(v) => formatUsd(String(v))} tick={{ fill: '#56627A', fontSize: 11 }} axisLine={false} tickLine={false} width={72} />
                    <Tooltip formatter={(v) => formatUsd(String(v))} labelFormatter={(ts) => formatDateTime(Number(ts))} />
                    <Line type="monotone" dataKey="price" name={asset.symbol} stroke="#D97706" strokeWidth={2} dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
          <Card>
            <CardHeader title="Last 24 hours" />
            {day.loading && !day.data ? (
              <Skeleton className="h-16" />
            ) : (
              <KeyValueList
                items={[
                  { label: 'Change', value: <ChangeBadge pct={daySeries?.change_pct} /> },
                  { label: 'High', value: stats ? formatUsd(stats.high) : '—' },
                  { label: 'Low', value: stats ? formatUsd(stats.low) : '—' },
                ]}
              />
            )}
          </Card>
        </div>
        <Card>
          <CardHeader title="Order ticket" description="Sell from one wallet for another." />
          {wallets.loading && !wallets.data ? (
            <Skeleton className="h-64" />
          ) : wallets.error ? (
            <ErrorState message={apiErrorMessage(wallets.error)} onRetry={wallets.reload} />
          ) : (
            <OrderTicket wallets={wallets.data ?? []} asset={asset.symbol} onPlaced={wallets.reload} />
          )}
        </Card>
      </div>
    </>
  );
}
