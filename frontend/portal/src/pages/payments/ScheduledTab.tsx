import { useState } from 'react';
import { CalendarClock, Plus } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { apiErrorMessage, parseAmountInput, type Wallet } from '@damp/web-shared/api';
import { paymentsApi, type Beneficiary, type ScheduledPayment, type ScheduleFrequency } from '@damp/web-shared/api/payments';
import { Can } from '@damp/web-shared/auth';
import { formatDateTime, useAsync } from '@damp/web-shared/lib';
import { AmountInput, Button, Callout, Card, CardHeader, ConfirmDialog, DataTable, Field, Input, Modal, MoneyText, Select, StatusBadge } from '@damp/web-shared/ui';
import { useWallets, walletOptionLabel } from '../../hooks/useWallets';

const frequencyText = (s: Pick<ScheduledPayment, 'frequency' | 'intervalDays'>) =>
  ({ ONCE: 'Once', WEEKLY: 'Every week', MONTHLY: 'Every month', EVERY_N_DAYS: `Every ${s.intervalDays} days` })[s.frequency];

/** Local "now" in the shape a datetime-local input wants. */
const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

/** Future payments to a saved payee: one-off or recurring, run by services/payments' scheduler. */
export default function ScheduledTab() {
  const schedules = useAsync(() => paymentsApi.scheduledPayments(), []);
  const payees = useAsync(() => paymentsApi.beneficiaries(), []);
  const wallets = useWallets();
  const [params] = useSearchParams();
  const [creating, setCreating] = useState(params.has('payee'));
  const [cancelling, setCancelling] = useState<ScheduledPayment | null>(null);
  const [history, setHistory] = useState<ScheduledPayment | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const payeeName = (id: string | null) => payees.data?.find((p) => p.id === id)?.name ?? 'Payee';
  const act = async (fn: () => Promise<unknown>) => {
    setActionError(null);
    try {
      await fn();
      schedules.reload();
    } catch (err) {
      setActionError(apiErrorMessage(err));
    }
  };

  return (
    <Card>
      <CardHeader
        title="Scheduled payments"
        description="Pay a saved payee later, or on repeat. Each payment runs once at its time; if it can’t be made it is retried, then you’re told."
        actions={
          <Can anyOf={['payments:write:own']}>
            <Button icon={<Plus className="size-4" aria-hidden />} onClick={() => setCreating(true)}>
              New schedule
            </Button>
          </Can>
        }
      />
      {actionError && <Callout tone="danger">{actionError}</Callout>}
      <DataTable
        caption="Scheduled payments"
        // Merchant subscriptions are managed on the Bills page.
        rows={schedules.data?.filter((s) => s.beneficiaryId)}
        loading={schedules.loading}
        error={schedules.error ? apiErrorMessage(schedules.error) : undefined}
        onRetry={schedules.reload}
        rowKey={(s) => s.id}
        empty={{ title: 'Nothing scheduled', body: 'Set up rent, a subscription or a future one-off payment.', icon: <CalendarClock className="size-6" aria-hidden /> }}
        columns={[
          { key: 'payee', header: 'Payee', render: (s) => <span className="font-semibold text-ink">{payeeName(s.beneficiaryId)}</span> },
          { key: 'freq', header: 'Repeats', hideOnMobile: true, render: (s) => <span className="text-muted">{frequencyText(s)}</span> },
          { key: 'next', header: 'Next run', render: (s) => <span className="text-muted">{s.status === 'ACTIVE' ? formatDateTime(s.nextRunAt) : '—'}</span> },
          { key: 'status', header: 'Status', render: (s) => <StatusBadge status={s.status} /> },
          { key: 'amount', header: 'Amount', align: 'right', render: (s) => <MoneyText money={s.amount} /> },
          {
            key: 'actions',
            header: <span className="sr-only">Actions</span>,
            align: 'right',
            render: (s) => (
              <div className="flex justify-end gap-1">
                <Button size="sm" variant="ghost" onClick={() => setHistory(s)}>
                  History
                </Button>
                <Can anyOf={['payments:write:own']}>
                  {s.status === 'ACTIVE' && (
                    <Button size="sm" variant="ghost" onClick={() => act(() => paymentsApi.pauseScheduledPayment(s.id))}>
                      Pause
                    </Button>
                  )}
                  {s.status === 'PAUSED' && (
                    <Button size="sm" variant="ghost" onClick={() => act(() => paymentsApi.resumeScheduledPayment(s.id))}>
                      Resume
                    </Button>
                  )}
                  {(s.status === 'ACTIVE' || s.status === 'PAUSED') && (
                    <Button size="sm" variant="ghost" onClick={() => setCancelling(s)}>
                      Cancel
                    </Button>
                  )}
                </Can>
              </div>
            ),
          },
        ]}
      />

      <NewScheduleModal open={creating} onClose={() => setCreating(false)} payees={payees.data ?? []} wallets={wallets.data ?? []} onCreated={schedules.reload} />
      <RunHistoryModal schedule={history} onClose={() => setHistory(null)} />

      <ConfirmDialog
        open={cancelling !== null}
        onClose={() => setCancelling(null)}
        title={`Cancel the payment to ${cancelling ? payeeName(cancelling.beneficiaryId) : ''}?`}
        confirmLabel="Cancel schedule"
        variant="warn"
        consequence="No further payments will be made. This can’t be undone."
        onConfirm={async () => {
          try {
            await paymentsApi.cancelScheduledPayment(cancelling!.id);
          } catch (err) {
            throw new Error(apiErrorMessage(err));
          }
          schedules.reload();
        }}
      />
    </Card>
  );
}

function RunHistoryModal({ schedule, onClose }: { schedule: ScheduledPayment | null; onClose: () => void }) {
  const detail = useAsync(() => (schedule ? paymentsApi.scheduledPayment(schedule.id) : Promise.resolve(null)), [schedule?.id]);
  return (
    <Modal open={schedule !== null} onClose={onClose} title="Run history" footer={<Button onClick={onClose}>Done</Button>}>
      {detail.error ? (
        <Callout tone="danger">{apiErrorMessage(detail.error)}</Callout>
      ) : !detail.data?.runs.length ? (
        <p className="text-sm text-muted">{detail.loading ? 'Loading…' : 'No payments have run yet.'}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {detail.data.runs.map((r) => (
            <li key={r.occurrence} className="flex items-center justify-between gap-3 text-sm">
              <span className="text-muted">
                #{r.occurrence} · {formatDateTime(r.createdAt)}
              </span>
              <span className="flex items-center gap-2">
                {r.error && <span className="text-xs text-muted">{r.error}</span>}
                <StatusBadge status={r.status} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

function NewScheduleModal({ open, onClose, payees, wallets, onCreated }: { open: boolean; onClose: () => void; payees: Beneficiary[]; wallets: Wallet[]; onCreated: () => void }) {
  const [params] = useSearchParams();
  const [form, setForm] = useState({
    beneficiaryId: params.get('payee') ?? '',
    amount: params.get('amount') ?? '',
    sourceWalletId: '',
    description: '',
    frequency: 'MONTHLY' as ScheduleFrequency,
    intervalDays: '7',
    startAt: localInput(new Date(Date.now() + 3_600_000)),
    endMode: 'never' as 'never' | 'date' | 'runs',
    endAt: '',
    maxRuns: '12',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const payee = payees.find((p) => p.id === form.beneficiaryId);
  // The scheduler can't hold a quote, so the source wallet must be in the payee's currency.
  const sources = wallets.filter((w) => payee && w.currency === payee.currency);

  const submit = async () => {
    if (!payee) return setError('Choose a payee.');
    const amount = parseAmountInput(form.amount, 2);
    if (!amount.ok) return setError('Enter an amount greater than zero.');
    setBusy(true);
    setError(null);
    try {
      await paymentsApi.createScheduledPayment({
        beneficiaryId: payee.id,
        amount: amount.value,
        currency: payee.currency,
        sourceWalletId: form.sourceWalletId || undefined,
        description: form.description.trim() || undefined,
        frequency: form.frequency,
        intervalDays: form.frequency === 'EVERY_N_DAYS' ? Number(form.intervalDays) : undefined,
        startAt: new Date(form.startAt).toISOString(),
        endAt: form.frequency !== 'ONCE' && form.endMode === 'date' && form.endAt ? new Date(form.endAt).toISOString() : undefined,
        maxRuns: form.frequency !== 'ONCE' && form.endMode === 'runs' ? Number(form.maxRuns) : undefined,
      });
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
      open={open}
      onClose={busy ? () => undefined : onClose}
      title="New scheduled payment"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={submit} loading={busy}>
            Schedule
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Payee">
          <Select value={form.beneficiaryId} onChange={(e) => setForm((f) => ({ ...f, beneficiaryId: e.target.value, sourceWalletId: '' }))}>
            <option value="">Choose a payee</option>
            {payees.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.currency}
              </option>
            ))}
          </Select>
        </Field>
        {payee && (
          <Field label="Pay from">
            <Select value={form.sourceWalletId} onChange={set('sourceWalletId')}>
              <option value="">Automatic {payee.currency} wallet</option>
              {sources.map((w) => (
                <option key={w.id} value={w.id}>
                  {walletOptionLabel(w)}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Amount">
          <AmountInput currency={payee?.currency ?? 'USD'} value={form.amount} onChange={set('amount')} />
        </Field>
        <Field label="Repeats">
          <Select value={form.frequency} onChange={set('frequency')}>
            <option value="ONCE">Once</option>
            <option value="WEEKLY">Every week</option>
            <option value="MONTHLY">Every month</option>
            <option value="EVERY_N_DAYS">Every N days</option>
          </Select>
        </Field>
        {form.frequency === 'EVERY_N_DAYS' && (
          <Field label="Days between payments">
            <Input type="number" min={1} max={365} value={form.intervalDays} onChange={set('intervalDays')} />
          </Field>
        )}
        <Field label={form.frequency === 'ONCE' ? 'When' : 'First payment'}>
          <Input type="datetime-local" value={form.startAt} onChange={set('startAt')} />
        </Field>
        {form.frequency !== 'ONCE' && (
          <>
            <Field label="Ends">
              <Select value={form.endMode} onChange={set('endMode')}>
                <option value="never">Never</option>
                <option value="date">On a date</option>
                <option value="runs">After a number of payments</option>
              </Select>
            </Field>
            {form.endMode === 'date' && (
              <Field label="Last date">
                <Input type="datetime-local" value={form.endAt} onChange={set('endAt')} />
              </Field>
            )}
            {form.endMode === 'runs' && (
              <Field label="Number of payments">
                <Input type="number" min={1} value={form.maxRuns} onChange={set('maxRuns')} />
              </Field>
            )}
          </>
        )}
        <Field label="Note (optional)">
          <Input value={form.description} maxLength={200} onChange={set('description')} />
        </Field>
        {error && <Callout tone="danger">{error}</Callout>}
      </div>
    </Modal>
  );
}
