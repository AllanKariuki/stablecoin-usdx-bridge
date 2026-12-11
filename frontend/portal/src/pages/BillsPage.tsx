import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarClock, Receipt, Search, Store } from 'lucide-react';
import { apiErrorMessage } from '@damp/web-shared/api';
import { MERCHANT_CATEGORIES, merchantsApi, type Merchant, type MerchantCategory } from '@damp/web-shared/api/merchants';
import { paymentsApi } from '@damp/web-shared/api/payments';
import { useAuth } from '@damp/web-shared/auth';
import { formatDateTime, humanize, useAsync } from '@damp/web-shared/lib';
import { Button, Callout, Card, ConfirmDialog, DataTable, Input, MoneyText, PageHeader, Segmented, StatusBadge, Tabs } from '@damp/web-shared/ui';
import { useWallets } from '../hooks/useWallets';
import MerchantProfileTab from './bills/MerchantProfileTab';
import PayMerchantModal from './bills/PayMerchantModal';
import SubscribeModal from './bills/SubscribeModal';

type Tab = 'browse' | 'saved' | 'subscriptions' | 'history' | 'profile';
type Target = { merchant: Merchant; reference: string } | null;

/** The merchant directory: browse billers and companies, save them with a bill reference, pay, subscribe. */
export default function BillsPage() {
  const { can } = useAuth();
  const [tab, setTab] = useState<Tab>('browse');
  const [category, setCategory] = useState<MerchantCategory | 'ALL'>('ALL');
  const [query, setQuery] = useState('');
  const [paying, setPaying] = useState<Target>(null);
  const [subscribing, setSubscribing] = useState<Target>(null);
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const merchants = useAsync(() => merchantsApi.list(), []);
  const saved = useAsync(() => merchantsApi.saved(), []);
  const history = useAsync(() => merchantsApi.payments(), []);
  const schedules = useAsync(() => paymentsApi.scheduledPayments(), []);
  const wallets = useWallets();

  // A merchant's static QR (POS) lands here as /bills?merchant=<id>: open its pay modal.
  const [params, setParams] = useSearchParams();
  const scanned = params.get('merchant');
  useEffect(() => {
    const m = scanned ? merchants.data?.find((x) => x.id === scanned) : undefined;
    if (!m) return;
    setPaying({ merchant: m, reference: '' });
    setParams({}, { replace: true });
  }, [scanned, merchants.data, setParams]);

  const byId = useMemo(() => new Map((merchants.data ?? []).map((m) => [m.id, m])), [merchants.data]);
  const nameOf = (id: string | null | undefined) => (id ? byId.get(id)?.name : undefined) ?? 'Merchant';
  const shown = (merchants.data ?? []).filter(
    (m) => (category === 'ALL' || m.category === category) && m.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const subscriptions = (schedules.data ?? []).filter((s) => s.merchantId);

  const act = async (fn: () => Promise<unknown>) => {
    setActionError(null);
    try {
      await fn();
      saved.reload();
      schedules.reload();
    } catch (err) {
      setActionError(apiErrorMessage(err));
    }
  };

  return (
    <>
      <PageHeader eyebrow="Bills & merchants" title="Bills & merchants" description="Pay utilities, airtime, subscriptions and businesses from any of your wallets." />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'browse', label: 'Browse' },
          { value: 'saved', label: 'Saved', count: saved.data?.length },
          { value: 'subscriptions', label: 'Subscriptions' },
          { value: 'history', label: 'History' },
          ...(can('merchants:apply') ? [{ value: 'profile' as const, label: 'My merchant profile' }] : []),
        ]}
      />
      {actionError && <Callout tone="danger">{actionError}</Callout>}

      {tab === 'browse' && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Segmented
              label="Category"
              value={category}
              onChange={setCategory}
              options={[{ value: 'ALL', label: 'All' }, ...MERCHANT_CATEGORIES]}
            />
            <label className="relative flex min-w-0 flex-1 items-center sm:max-w-xs">
              <span className="sr-only">Search merchants</span>
              <Search className="pointer-events-none absolute left-3.5 size-4 text-subtle" aria-hidden />
              <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search merchants" className="pl-10" />
            </label>
          </div>
          {merchants.error ? (
            <Callout tone="danger">{apiErrorMessage(merchants.error)}</Callout>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {shown.map((m) => (
                <Card key={m.id}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-extrabold text-navy">{m.name}</h3>
                      <p className="text-xs text-muted">{humanize(m.category)} · {m.currency}</p>
                    </div>
                    <Store className="size-5 text-subtle" aria-hidden />
                  </div>
                  <p className="mt-2 text-sm text-muted">{m.description}</p>
                  <div className="mt-4 flex gap-2">
                    <Button size="sm" onClick={() => setPaying({ merchant: m, reference: '' })}>
                      Pay
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => setSubscribing({ merchant: m, reference: '' })}>
                      Subscribe
                    </Button>
                  </div>
                </Card>
              ))}
              {!merchants.loading && shown.length === 0 && <p className="text-sm text-muted">No merchants match.</p>}
            </div>
          )}
        </div>
      )}

      {tab === 'saved' && (
        <Card>
          <DataTable
            caption="Saved merchants"
            rows={saved.data}
            loading={saved.loading}
            error={saved.error ? apiErrorMessage(saved.error) : undefined}
            onRetry={saved.reload}
            rowKey={(s) => s.id}
            empty={{ title: 'Nothing saved', body: 'Save a merchant after paying it to pay again in one tap.', icon: <Receipt className="size-6" aria-hidden /> }}
            columns={[
              { key: 'm', header: 'Merchant', render: (s) => <span className="font-semibold text-ink">{nameOf(s.merchantId)}</span> },
              { key: 'ref', header: 'Reference', render: (s) => <span className="font-mono text-[13px] text-muted">{s.billReference}</span> },
              {
                key: 'actions',
                header: <span className="sr-only">Actions</span>,
                align: 'right',
                render: (s) => (
                  <div className="flex justify-end gap-1">
                    <Button size="sm" disabled={!byId.has(s.merchantId)} onClick={() => setPaying({ merchant: byId.get(s.merchantId)!, reference: s.billReference })}>
                      Pay
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => act(() => merchantsApi.unsave(s.id))}>
                      Remove
                    </Button>
                  </div>
                ),
              },
            ]}
          />
        </Card>
      )}

      {tab === 'subscriptions' && (
        <Card>
          <DataTable
            caption="Subscriptions"
            rows={subscriptions}
            loading={schedules.loading}
            error={schedules.error ? apiErrorMessage(schedules.error) : undefined}
            onRetry={schedules.reload}
            rowKey={(s) => s.id}
            empty={{ title: 'No subscriptions', body: 'Choose Subscribe on a merchant to pay it on repeat.', icon: <CalendarClock className="size-6" aria-hidden /> }}
            columns={[
              { key: 'm', header: 'Merchant', render: (s) => <span className="font-semibold text-ink">{nameOf(s.merchantId)}</span> },
              { key: 'ref', header: 'Reference', hideOnMobile: true, render: (s) => <span className="font-mono text-[13px] text-muted">{s.billReference}</span> },
              { key: 'freq', header: 'Repeats', hideOnMobile: true, render: (s) => <span className="text-muted">{humanize(s.frequency)}</span> },
              { key: 'next', header: 'Next run', render: (s) => <span className="text-muted">{s.status === 'ACTIVE' ? formatDateTime(s.nextRunAt) : '—'}</span> },
              { key: 'status', header: 'Status', render: (s) => <StatusBadge status={s.status} /> },
              { key: 'amount', header: 'Amount', align: 'right', render: (s) => <MoneyText money={s.amount} /> },
              {
                key: 'actions',
                header: <span className="sr-only">Actions</span>,
                align: 'right',
                render: (s) => (
                  <div className="flex justify-end gap-1">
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
                      <Button size="sm" variant="ghost" onClick={() => setCancelling(s.id)}>
                        Cancel
                      </Button>
                    )}
                  </div>
                ),
              },
            ]}
          />
        </Card>
      )}

      {tab === 'history' && (
        <Card>
          <DataTable
            caption="Merchant payments"
            rows={history.data}
            loading={history.loading}
            error={history.error ? apiErrorMessage(history.error) : undefined}
            onRetry={history.reload}
            rowKey={(p) => p.id}
            empty={{ title: 'No merchant payments yet', body: 'Bills and merchant payments you make appear here.', icon: <Receipt className="size-6" aria-hidden /> }}
            columns={[
              { key: 'm', header: 'Merchant', render: (p) => <span className="font-semibold text-ink">{p.merchantName}</span> },
              { key: 'ref', header: 'Reference', hideOnMobile: true, render: (p) => <span className="font-mono text-[13px] text-muted">{p.billReference}</span> },
              { key: 'when', header: 'Date', hideOnMobile: true, render: (p) => <span className="text-muted">{formatDateTime(p.createdAt)}</span> },
              { key: 'status', header: 'Status', render: (p) => <StatusBadge status={p.status} /> },
              { key: 'amount', header: 'Amount', align: 'right', render: (p) => <MoneyText money={p.amount} /> },
            ]}
          />
        </Card>
      )}

      {tab === 'profile' && <MerchantProfileTab wallets={wallets.data ?? []} />}

      <PayMerchantModal
        merchant={paying?.merchant ?? null}
        reference={paying?.reference}
        wallets={wallets.data ?? []}
        saved={Boolean(paying && saved.data?.some((s) => s.merchantId === paying.merchant.id && s.billReference === paying.reference))}
        onClose={() => {
          setPaying(null);
          history.reload();
        }}
        onSaved={saved.reload}
      />
      <SubscribeModal merchant={subscribing?.merchant ?? null} reference={subscribing?.reference} wallets={wallets.data ?? []} onClose={() => setSubscribing(null)} onCreated={() => { schedules.reload(); setTab('subscriptions'); }} />

      <ConfirmDialog
        open={cancelling !== null}
        onClose={() => setCancelling(null)}
        title="Cancel this subscription?"
        confirmLabel="Cancel subscription"
        variant="warn"
        consequence="No further payments will be made. This can’t be undone."
        onConfirm={async () => {
          try {
            await paymentsApi.cancelScheduledPayment(cancelling!);
          } catch (err) {
            throw new Error(apiErrorMessage(err));
          }
          schedules.reload();
        }}
      />
    </>
  );
}
