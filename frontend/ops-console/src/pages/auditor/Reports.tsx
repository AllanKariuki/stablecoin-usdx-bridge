import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileBarChart, Play } from 'lucide-react';
import { apiErrorMessage } from '@damp/web-shared/api';
import { reportsApi, type ReportDefinition } from '@damp/web-shared/api/reports';
import { Can } from '@damp/web-shared/auth';
import { formatDateTime, humanize, timeAgo, useAsync } from '@damp/web-shared/lib';
import { Button, Callout, Card, CardHeader, DataTable, ErrorState, Field, Input, Modal, PageHeader, Select, Skeleton, StatusBadge } from '@damp/web-shared/ui';
import { PAGE_SIZES } from '../../list';

// Kinds that take inputs; the rest run directly.
const NEEDS_INPUTS = new Set(['WALLET_STATEMENT', 'TRIAL_BALANCE', 'TRANSACTION_REGISTER']);
// No currency-list API exists yet; these are the ledger's currencies.
const CURRENCIES = ['USD', 'KES', 'USDX'];

/**
 * Report definitions and their runs. Running a report reads data and records
 * a run (reports:read); it changes nothing in the ledger, so it is available
 * to auditors. A run's CSV is the stored result, never a fresh query.
 */
export default function Reports() {
  const defs = useAsync(() => reportsApi.definitions(), []);
  const runs = useAsync(() => reportsApi.runs(50), []);
  const [starting, setStarting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  const [form, setForm] = useState<ReportDefinition | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | undefined>();

  const start = async (definitionId: string, params: Record<string, string> = {}) => {
    setStarting(definitionId);
    setError(null);
    try {
      const run = await reportsApi.start(definitionId, params);
      navigate(`/reports/runs/${encodeURIComponent(run.id)}`);
    } catch (err) {
      setForm(null);
      setError(apiErrorMessage(err));
    } finally {
      setStarting(null);
    }
  };

  const open = (d: ReportDefinition) => {
    if (!NEEDS_INPUTS.has(d.kind)) return start(d.id);
    setValues({});
    setFormError(undefined);
    setForm(d);
  };

  const submitForm = (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    if (form.kind === 'WALLET_STATEMENT' && !values.walletId?.trim()) return setFormError('Enter a wallet id.');
    if (values.from && values.to && values.to < values.from) return setFormError('To must be on or after From.');
    setFormError(undefined);
    const params = Object.fromEntries(Object.entries(values).filter(([, v]) => v.trim()).map(([k, v]) => [k, v.trim()]));
    return start(form.id, params);
  };

  return (
    <>
      <PageHeader eyebrow="Evidence" title="Reports" description="Trial balance packs, reconciliation history and statements, each run kept as a record with a result hash." />
      {error && <Callout tone="danger" className="mb-5">{error}</Callout>}
      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {defs.loading
          ? [0, 1, 2].map((i) => <Skeleton key={i} className="h-36 rounded-card" />)
          : defs.error
            ? <Card className="sm:col-span-2 xl:col-span-3"><ErrorState message={apiErrorMessage(defs.error)} onRetry={defs.reload} /></Card>
            : defs.data?.map((d) => (
                <Card key={d.id} interactive className="flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <span className="grid size-10 place-items-center rounded-[12px] bg-action-tint text-action">
                      <FileBarChart className="size-5" aria-hidden />
                    </span>
                    <span className="eyebrow text-[11px]">{humanize(d.kind)}</span>
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-navy">{d.name}</h2>
                    <p className="mt-1 text-[13px] leading-relaxed text-muted">{d.description}</p>
                  </div>
                  <Can anyOf={['reports:read']}>
                    <Button size="sm" variant="secondary" className="mt-auto self-start" loading={starting === d.id} icon={<Play className="size-3.5" aria-hidden />} onClick={() => open(d)}>
                      Run report
                    </Button>
                  </Can>
                </Card>
              ))}
      </div>
      <Card>
        <CardHeader title="Runs" />
        <DataTable
          caption="Report runs"
          pageSize={10}
          pageSizeOptions={PAGE_SIZES}
          rows={runs.data}
          loading={runs.loading}
          error={runs.error ? apiErrorMessage(runs.error) : undefined}
          onRetry={runs.reload}
          rowKey={(r) => r.id}
          onRowClick={(r) => navigate(`/reports/runs/${encodeURIComponent(r.id)}`)}
          empty={{ icon: <FileBarChart className="size-6" aria-hidden />, title: 'No runs yet', body: 'Run a report above to create one.' }}
          columns={[
            { key: 'kind', header: 'Report', render: (r) => <span className="font-semibold">{humanize(r.kind)}</span> },
            { key: 'at', header: 'Started', render: (r) => <span title={formatDateTime(r.startedAt)}>{timeAgo(r.startedAt)}</span> },
            { key: 'rows', header: 'Rows', align: 'right', render: (r) => <span className="font-mono tabular-nums">{r.rowCount}</span>, hideOnMobile: true },
            { key: 'by', header: 'Requested by', render: (r) => <span className="font-mono text-[12.5px]">{r.requestedBy.slice(0, 12)}</span>, hideOnMobile: true },
            { key: 'status', header: 'Status', align: 'right', render: (r) => <StatusBadge status={r.status} /> },
          ]}
        />
      </Card>
      <Modal
        open={!!form}
        onClose={() => setForm(null)}
        title={form ? `Run ${form.name}` : ''}
        footer={
          <>
            <Button variant="secondary" onClick={() => setForm(null)}>Cancel</Button>
            <Button form="run-inputs" type="submit" loading={starting === form?.id}>Run report</Button>
          </>
        }
      >
        {form && (
          <form id="run-inputs" onSubmit={submitForm} className="flex flex-col gap-4">
            {form.kind === 'WALLET_STATEMENT' && (
              <Field label="Wallet id" error={formError} hint="The wallet to produce a statement for.">
                <Input value={values.walletId ?? ''} onChange={(e) => setValues({ ...values, walletId: e.target.value })} autoFocus />
              </Field>
            )}
            {form.kind === 'TRIAL_BALANCE' && (
              <Field label="Currency">
                <Select value={values.currency ?? 'USD'} onChange={(e) => setValues({ ...values, currency: e.target.value })}>
                  {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
                </Select>
              </Field>
            )}
            {(form.kind === 'WALLET_STATEMENT' || form.kind === 'TRANSACTION_REGISTER') && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="From" optional>
                  <Input type="date" value={values.from ?? ''} onChange={(e) => setValues({ ...values, from: e.target.value })} />
                </Field>
                <Field label="To" optional error={form.kind === 'TRANSACTION_REGISTER' ? formError : undefined}>
                  <Input type="date" min={values.from || undefined} value={values.to ?? ''} onChange={(e) => setValues({ ...values, to: e.target.value })} />
                </Field>
              </div>
            )}
          </form>
        )}
      </Modal>
    </>
  );
}
