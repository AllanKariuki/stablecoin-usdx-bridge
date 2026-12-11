import { useState } from 'react';
import { ReceiptText } from 'lucide-react';
import { apiErrorMessage, categoryLabel, planningApi, PLANNING_CATEGORIES, type PlanningCategory } from '@damp/web-shared/api';
import { Can } from '@damp/web-shared/auth';
import { formatDateTime, useAsync } from '@damp/web-shared/lib';
import { Callout, Card, CardHeader, DataTable, Input, Select } from '@damp/web-shared/ui';
import { currentMonth } from '../../lib/planning';

/** The month's settled payments out, each with the category it counts under. */
export default function PlanningTransactionsTab() {
  const [month, setMonth] = useState(currentMonth());
  const list = useAsync(() => planningApi.transactions(month), [month]);
  const [error, setError] = useState<string | null>(null);

  const recategorize = async (intentId: string, category: PlanningCategory) => {
    setError(null);
    try {
      await planningApi.setCategory(intentId, category);
      list.reload();
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  };

  return (
    <Card>
      <CardHeader
        title="Spending"
        description="Change a payment’s category and your budgets follow."
        actions={<Input type="month" aria-label="Month" value={month} max={currentMonth()} onChange={(e) => e.target.value && setMonth(e.target.value)} />}
      />
      {error && <Callout tone="danger">{error}</Callout>}
      <DataTable
        caption="Spending"
        rows={list.data?.transactions}
        loading={list.loading}
        error={list.error ? apiErrorMessage(list.error) : undefined}
        onRetry={list.reload}
        rowKey={(t) => t.intentId}
        empty={{ title: 'No spending this month', body: 'Settled payments out show up here.', icon: <ReceiptText className="size-6" aria-hidden /> }}
        columns={[
          { key: 'when', header: 'Date', hideOnMobile: true, render: (t) => <span className="text-muted">{formatDateTime(t.settledAt)}</span> },
          { key: 'who', header: 'Paid to', render: (t) => <span className="font-semibold text-ink">{t.counterparty || '—'}</span> },
          {
            key: 'category',
            header: 'Category',
            render: (t) => (
              <Can anyOf={['payments:write:own']} fallback={<span className="text-muted">{categoryLabel(t.category)}</span>}>
                <Select aria-label={`Category for ${t.counterparty || t.intentId}`} value={t.category} onChange={(e) => recategorize(t.intentId, e.target.value as PlanningCategory)}>
                  {PLANNING_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{categoryLabel(c)}</option>
                  ))}
                </Select>
              </Can>
            ),
          },
          { key: 'amount', header: 'Amount', align: 'right', render: (t) => <span className="font-semibold tabular-nums">{t.currency} {t.amount}</span> },
        ]}
      />
    </Card>
  );
}
