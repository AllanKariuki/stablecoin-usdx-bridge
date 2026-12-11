import { useState } from 'react';
import { Plus, Trash2, Pencil } from 'lucide-react';
import { apiErrorMessage, categoryLabel, parseAmountInput, planningApi, PLANNING_CATEGORIES, type PlanningBudget, type PlanningCategory } from '@damp/web-shared/api';
import { Can } from '@damp/web-shared/auth';
import { useAsync } from '@damp/web-shared/lib';
import { AmountInput, Button, Callout, Card, CardHeader, ConfirmDialog, EmptyState, ErrorState, Field, Modal, Select, Skeleton } from '@damp/web-shared/ui';
import BudgetBar from '../../components/BudgetBar';
import { useWallets } from '../../hooks/useWallets';

export default function BudgetsTab() {
  const budgets = useAsync(() => planningApi.budgets(), []);
  const wallets = useWallets();
  const [editing, setEditing] = useState<PlanningBudget | 'new' | null>(null);
  const [deleting, setDeleting] = useState<PlanningBudget | null>(null);
  const currencies = [...new Set(['USD', 'KES', ...(wallets.data ?? []).map((w) => w.currency)])];

  return (
    <Card>
      <CardHeader
        title="Monthly budgets"
        description="Spending is what you pay out each month, by category. You’re told at 80% and again at 100%."
        actions={
          <Can anyOf={['payments:write:own']}>
            <Button icon={<Plus className="size-4" aria-hidden />} onClick={() => setEditing('new')}>
              New budget
            </Button>
          </Can>
        }
      />
      {budgets.error ? (
        <ErrorState message={apiErrorMessage(budgets.error)} onRetry={budgets.reload} />
      ) : !budgets.data ? (
        <Skeleton className="h-32 w-full" />
      ) : budgets.data.budgets.length === 0 ? (
        <EmptyState title="No budgets yet">Set a monthly limit for groceries, bills or anything else.</EmptyState>
      ) : (
        <ul className="flex flex-col gap-4">
          {budgets.data.budgets.map((b) => (
            <li key={b.id} className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="font-semibold text-ink">{categoryLabel(b.category)}</span>
                <span className="flex items-center gap-1">
                  <span className="tabular-nums text-muted">
                    {b.currency} {b.spent} of {b.monthlyLimit} · {b.remaining} left
                  </span>
                  <Can anyOf={['payments:write:own']}>
                    <Button size="sm" variant="ghost" aria-label={`Edit ${categoryLabel(b.category)} budget`} onClick={() => setEditing(b)}>
                      <Pencil className="size-4" aria-hidden />
                    </Button>
                    <Button size="sm" variant="ghost" aria-label={`Delete ${categoryLabel(b.category)} budget`} onClick={() => setDeleting(b)}>
                      <Trash2 className="size-4" aria-hidden />
                    </Button>
                  </Can>
                </span>
              </div>
              <BudgetBar pct={b.pct} label={`${categoryLabel(b.category)} budget`} />
            </li>
          ))}
        </ul>
      )}

      {editing && <BudgetModal budget={editing === 'new' ? null : editing} currencies={currencies} onClose={() => setEditing(null)} onSaved={budgets.reload} />}

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={`Delete the ${deleting ? categoryLabel(deleting.category) : ''} budget?`}
        confirmLabel="Delete budget"
        variant="warn"
        consequence="You won’t get alerts for it any more. Your spending isn’t affected."
        onConfirm={async () => {
          try {
            await planningApi.deleteBudget(deleting!.id);
          } catch (err) {
            throw new Error(apiErrorMessage(err));
          }
          budgets.reload();
        }}
      />
    </Card>
  );
}

function BudgetModal({ budget, currencies, onClose, onSaved }: { budget: PlanningBudget | null; currencies: string[]; onClose: () => void; onSaved: () => void }) {
  const [category, setCategory] = useState<PlanningCategory>(budget?.category ?? 'GROCERIES');
  const [currency, setCurrency] = useState(budget?.currency ?? currencies[0]);
  const [limit, setLimit] = useState(budget?.monthlyLimit ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const amount = parseAmountInput(limit, 2);
    if (!amount.ok) return setError(amount.error);
    setBusy(true);
    setError(null);
    try {
      // Saving the same category and currency again replaces the limit.
      await planningApi.saveBudget({ category, currency, monthlyLimit: amount.value });
      onSaved();
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={busy ? () => undefined : onClose}
      title={budget ? 'Edit budget' : 'New budget'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={submit} loading={busy}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Category">
          <Select value={category} disabled={budget !== null} onChange={(e) => setCategory(e.target.value as PlanningCategory)}>
            {PLANNING_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {categoryLabel(c)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Currency">
          <Select value={currency} disabled={budget !== null} onChange={(e) => setCurrency(e.target.value)}>
            {currencies.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Monthly limit">
          <AmountInput currency={currency} value={limit} onChange={(e) => setLimit(e.target.value)} />
        </Field>
        {error && <Callout tone="danger">{error}</Callout>}
      </div>
    </Modal>
  );
}
