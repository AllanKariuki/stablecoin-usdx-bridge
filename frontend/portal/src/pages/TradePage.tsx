import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { apiErrorMessage, ordersApi, ratesApi } from '@damp/web-shared/api';
import { useAsync } from '@damp/web-shared/lib';
import { Badge, Card, CardHeader, DataTable, PageHeader } from '@damp/web-shared/ui';
import OrdersTables from '../components/OrdersTables';
import { formatPct, formatUsd, TRADE_ASSETS as ASSETS } from '../lib/portfolio';

export function ChangeBadge({ pct }: { pct: string | null | undefined }) {
  if (!pct) return <Badge tone="neutral">—</Badge>;
  const up = !pct.startsWith('-');
  return (
    <Badge tone="neutral" className={up ? 'text-cyan-ink' : 'text-warn-ink'}>
      {up ? <ArrowUpRight className="size-3.5" aria-hidden /> : <ArrowDownRight className="size-3.5" aria-hidden />}
      {formatPct(pct)}
      <span className="sr-only">{up ? '(up)' : '(down)'}</span>
    </Badge>
  );
}

/** Markets, open orders and order history. Price and 24h change come from the 1D history series. */
export default function TradePage() {
  const prices = useAsync(() => ratesApi.history(ASSETS.map((a) => a.symbol), '1D', 'USD'), []);
  const orders = useAsync(() => ordersApi.list(), []);
  const open = useMemo(() => orders.data?.filter((o) => o.status === 'OPEN' || o.status === 'PENDING_HOLD'), [orders.data]);
  const closed = useMemo(() => orders.data?.filter((o) => o.status !== 'OPEN' && o.status !== 'PENDING_HOLD'), [orders.data]);

  return (
    <>
      <PageHeader eyebrow="Trade" title="Trade" description="Watch the market and set limit or stop orders that fill for you when the rate is right." />
      <div className="flex flex-col gap-5">
        <Card>
          <CardHeader title="Markets" description="Priced in US dollars, 24 hour change." />
          <DataTable
            caption="Markets"
            rows={[...ASSETS]}
            loading={prices.loading && !prices.data}
            error={prices.error ? apiErrorMessage(prices.error) : undefined}
            onRetry={prices.reload}
            rowKey={(a) => a.symbol}
            columns={[
              { key: 'asset', header: 'Asset', render: (a) => <Link to={`/trade/${a.symbol}`} className="font-semibold text-action no-underline hover:underline">{a.name} · {a.symbol}</Link> },
              {
                key: 'price',
                header: 'Price',
                align: 'right',
                render: (a) => {
                  const points = prices.data?.series.find((s) => s.symbol === a.symbol)?.points;
                  const last = points?.[points.length - 1]?.price;
                  return <span className="font-mono text-[12.5px]">{last ? formatUsd(last) : '—'}</span>;
                },
              },
              { key: 'change', header: '24h', align: 'right', render: (a) => <ChangeBadge pct={prices.data?.series.find((s) => s.symbol === a.symbol)?.change_pct} /> },
            ]}
          />
        </Card>
        <OrdersTables open={open} closed={closed} loading={orders.loading && !orders.data} error={orders.error} onRetry={orders.reload} onChanged={orders.reload} />
      </div>
    </>
  );
}
