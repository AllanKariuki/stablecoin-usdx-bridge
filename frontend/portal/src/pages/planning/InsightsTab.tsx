import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiErrorMessage, planningApi } from '@damp/web-shared/api';
import { useAsync } from '@damp/web-shared/lib';
import { Card, CardHeader, ErrorState, Segmented, Skeleton } from '@damp/web-shared/ui';
import CategoryDonut from '../../components/CategoryDonut';
import { currenciesOf } from '../../lib/planning';

/** Charts mix nothing: one currency at a time, since KES and USD amounts cannot share an axis. */
export default function InsightsTab() {
  const insights = useAsync(() => planningApi.insights(6), []);
  const [picked, setPicked] = useState<string>();

  if (insights.error) return <ErrorState message={apiErrorMessage(insights.error)} onRetry={insights.reload} />;
  if (!insights.data) return <Skeleton className="h-64 w-full" />;

  const { months, categories, topCounterparties } = insights.data;
  const currencies = currenciesOf([...months.flatMap((m) => [...m.spent, ...m.inflows]), ...categories]);
  const currency = picked ?? currencies[0] ?? 'USD';
  const total = (rows: Array<{ currency: string; amount: string }>) => Number(rows.find((r) => r.currency === currency)?.amount ?? 0);
  const bars = months.map((m) => ({ month: m.month, Spent: total(m.spent), 'Money in': total(m.inflows) }));

  return (
    <div className="flex flex-col gap-4">
      {currencies.length > 1 && (
        <Segmented label="Currency" value={currency} onChange={setPicked} options={currencies.map((c) => ({ value: c, label: c }))} />
      )}
      <Card>
        <CardHeader title="Month by month" description={`Spent and money in, ${currency}. Money in counts deposits only.`} />
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={bars}>
              <CartesianGrid vertical={false} stroke="#e2e8f2" />
              <XAxis dataKey="month" />
              <YAxis width={56} />
              <Tooltip />
              <Bar dataKey="Spent" fill="#1463d6" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Money in" fill="#0e9f8e" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="By category" description="This month" />
          <CategoryDonut rows={categories.filter((c) => c.currency === currency)} currency={currency} />
        </Card>
        <Card>
          <CardHeader title="Top payees" description="This month" />
          {topCounterparties.filter((t) => t.currency === currency).length === 0 ? (
            <p className="text-sm text-muted">Nothing paid out this month yet.</p>
          ) : (
            <ol className="flex flex-col gap-2 text-sm">
              {topCounterparties.filter((t) => t.currency === currency).map((t) => (
                <li key={t.counterparty} className="flex justify-between gap-2">
                  <span className="text-ink">{t.counterparty}</span>
                  <span className="tabular-nums text-muted">{currency} {t.amount}</span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </div>
  );
}
