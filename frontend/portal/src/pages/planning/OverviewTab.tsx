import { Link } from 'react-router-dom';
import { apiErrorMessage, planningApi, categoryLabel } from '@damp/web-shared/api';
import { useAsync } from '@damp/web-shared/lib';
import { Card, CardHeader, ErrorState, Skeleton } from '@damp/web-shared/ui';
import BudgetBar from '../../components/BudgetBar';
import CategoryDonut from '../../components/CategoryDonut';
import { budgetTone } from '../../lib/planning';

export default function OverviewTab() {
  const budgets = useAsync(() => planningApi.budgets(), []);
  const goals = useAsync(() => planningApi.goals(), []);
  const insights = useAsync(() => planningApi.insights(1), []);

  const error = budgets.error ?? goals.error ?? insights.error;
  if (error) return <ErrorState message={apiErrorMessage(error)} onRetry={() => { budgets.reload(); goals.reload(); insights.reload(); }} />;
  if (!budgets.data || !goals.data || !insights.data) return <Skeleton className="h-48 w-full" />;

  const over = budgets.data.budgets.filter((b) => budgetTone(b.pct) === 'danger').length;
  const near = budgets.data.budgets.filter((b) => budgetTone(b.pct) === 'warn').length;
  const currency = insights.data.categories[0]?.currency ?? 'USD';
  const open = goals.data.goals.filter((g) => g.status !== 'CLOSED');

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader title="This month’s budgets" description={`${over} over limit · ${near} close to it`} actions={<Link to="/planning/budgets" className="text-sm text-action">Manage</Link>} />
        {budgets.data.budgets.length === 0 ? (
          <p className="text-sm text-muted">No budgets yet. Set one to get alerts as you approach it.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {budgets.data.budgets.slice(0, 5).map((b) => (
              <li key={b.id} className="flex flex-col gap-1">
                <div className="flex justify-between text-sm">
                  <span className="text-ink">{categoryLabel(b.category)}</span>
                  <span className="tabular-nums text-muted">{b.currency} {b.spent} / {b.monthlyLimit}</span>
                </div>
                <BudgetBar pct={b.pct} label={`${categoryLabel(b.category)} budget`} />
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card>
        <CardHeader title="Where it went" description="Spending this month, by category" />
        <CategoryDonut rows={insights.data.categories.filter((c) => c.currency === currency)} currency={currency} />
      </Card>
      <Card className="lg:col-span-2">
        <CardHeader title="Savings goals" actions={<Link to="/planning/goals" className="text-sm text-action">Manage</Link>} />
        {open.length === 0 ? (
          <p className="text-sm text-muted">No goals yet.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {open.slice(0, 3).map((g) => (
              <li key={g.id} className="flex flex-col gap-1">
                <div className="flex justify-between text-sm">
                  <span className="text-ink">{g.name}</span>
                  <span className="tabular-nums text-muted">{g.pct}%</span>
                </div>
                <BudgetBar pct={g.pct} tone="ok" label={`${g.name} progress`} />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
