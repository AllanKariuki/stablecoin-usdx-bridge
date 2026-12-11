import { useState } from 'react';
import { Plus, Target } from 'lucide-react';
import { apiErrorMessage, newIdempotencyKey, parseAmountInput, planningApi, type SavingsGoal } from '@damp/web-shared/api';
import { Can } from '@damp/web-shared/auth';
import { useAsync } from '@damp/web-shared/lib';
import { AmountInput, Badge, Button, Callout, Card, CardHeader, ConfirmDialog, EmptyState, ErrorState, Field, Input, Modal, Select, Skeleton } from '@damp/web-shared/ui';
import BudgetBar from '../../components/BudgetBar';
import { isFrozen, useWallets, walletOptionLabel } from '../../hooks/useWallets';

type Action = { kind: 'contribute' | 'withdraw'; goal: SavingsGoal };

export default function GoalsTab() {
  const goals = useAsync(() => planningApi.goals(), []);
  const [creating, setCreating] = useState(false);
  const [action, setAction] = useState<Action | null>(null);
  const [closing, setClosing] = useState<SavingsGoal | null>(null);
  const open = goals.data?.goals.filter((g) => g.status !== 'CLOSED');

  return (
    <Card>
      <CardHeader
        title="Savings goals"
        description="Money you put towards a goal is set aside in the wallet you pick. It stays yours and you can take it back any time."
        actions={
          <Can anyOf={['payments:write:own']}>
            <Button icon={<Plus className="size-4" aria-hidden />} onClick={() => setCreating(true)}>
              New goal
            </Button>
          </Can>
        }
      />
      {goals.error ? (
        <ErrorState message={apiErrorMessage(goals.error)} onRetry={goals.reload} />
      ) : !open ? (
        <Skeleton className="h-32 w-full" />
      ) : open.length === 0 ? (
        <EmptyState icon={<Target className="size-6" aria-hidden />} title="No goals yet">Pick something to save for and set a target.</EmptyState>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {open.map((g) => (
            <li key={g.id} className="flex flex-col gap-3 rounded-card border border-line p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-ink">{g.name}</span>
                {g.status === 'COMPLETED' && <Badge tone="cyan">Reached</Badge>}
              </div>
              <BudgetBar pct={g.pct} tone="ok" label={`${g.name} progress`} />
              <p className="text-sm tabular-nums text-muted">
                {g.currency} {g.saved} of {g.targetAmount} · {g.pct}%{g.targetDate ? ` · by ${g.targetDate}` : ''}
              </p>
              <Can anyOf={['payments:write:own']}>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => setAction({ kind: 'contribute', goal: g })}>Add money</Button>
                  <Button size="sm" variant="secondary" onClick={() => setAction({ kind: 'withdraw', goal: g })}>Take out</Button>
                  <Button size="sm" variant="ghost" onClick={() => setClosing(g)}>Close</Button>
                </div>
              </Can>
            </li>
          ))}
        </ul>
      )}

      {creating && <NewGoalModal onClose={() => setCreating(false)} onCreated={goals.reload} />}
      {action && <MoveModal action={action} onClose={() => setAction(null)} onDone={goals.reload} />}

      <ConfirmDialog
        open={closing !== null}
        onClose={() => setClosing(null)}
        title={`Close “${closing?.name ?? ''}”?`}
        confirmLabel="Close goal"
        variant="warn"
        consequence={`Everything saved (${closing?.currency} ${closing?.saved}) goes back to your wallet.`}
        onConfirm={async () => {
          try {
            await planningApi.close(closing!.id);
          } catch (err) {
            throw new Error(apiErrorMessage(err));
          }
          goals.reload();
        }}
      />
    </Card>
  );
}

function NewGoalModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const wallets = useWallets();
  const usable = (wallets.data ?? []).filter((w) => !isFrozen(w));
  const [name, setName] = useState('');
  const [walletId, setWalletId] = useState('');
  const [target, setTarget] = useState('');
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wallet = usable.find((w) => w.id === (walletId || usable[0]?.id));

  const submit = async () => {
    if (!name.trim()) return setError('Give the goal a name.');
    if (!wallet) return setError('Choose a wallet.');
    const amount = parseAmountInput(target, wallet.balance.decimals);
    if (!amount.ok) return setError(amount.error);
    setBusy(true);
    setError(null);
    try {
      await planningApi.createGoal({ name: name.trim(), walletId: wallet.id, targetAmount: amount.value, targetDate: date || undefined });
      onCreated();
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
      title="New savings goal"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={submit} loading={busy}>Create goal</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Name"><Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Save from">
          <Select value={wallet?.id ?? ''} onChange={(e) => setWalletId(e.target.value)}>
            {usable.map((w) => <option key={w.id} value={w.id}>{walletOptionLabel(w)}</option>)}
          </Select>
        </Field>
        <Field label="Target"><AmountInput currency={wallet?.currency ?? 'USD'} value={target} onChange={(e) => setTarget(e.target.value)} /></Field>
        <Field label="Target date (optional)"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        {error && <Callout tone="danger">{error}</Callout>}
      </div>
    </Modal>
  );
}

/** Contribute or withdraw. The idempotency key is made when the modal opens and reused if the submit is retried. */
function MoveModal({ action, onClose, onDone }: { action: Action; onClose: () => void; onDone: () => void }) {
  const { kind, goal } = action;
  const [key] = useState(newIdempotencyKey);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const adding = kind === 'contribute';

  const submit = async () => {
    const parsed = parseAmountInput(amount, 8);
    if (!parsed.ok) return setError(parsed.error);
    setBusy(true);
    setError(null);
    try {
      await (adding ? planningApi.contribute : planningApi.withdraw)(goal.id, parsed.value, key);
      onDone();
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
      title={adding ? `Add to ${goal.name}` : `Take out of ${goal.name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={submit} loading={busy}>{adding ? 'Add money' : 'Take out'}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Amount"><AmountInput currency={goal.currency} value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        {error && <Callout tone="danger">{error}</Callout>}
      </div>
    </Modal>
  );
}
