import { useState } from 'react';
import { apiErrorMessage, type Wallet } from '@damp/web-shared/api';
import { MERCHANT_CATEGORIES, merchantsApi, type Merchant, type MerchantCategory } from '@damp/web-shared/api/merchants';
import { humanize, useAsync } from '@damp/web-shared/lib';
import { Button, Callout, Card, CardHeader, DataTable, Field, Input, Select, StatusBadge } from '@damp/web-shared/ui';
import { walletOptionLabel } from '../../hooks/useWallets';

/** A company applies to become a merchant (paid into one of its wallets); ops approves. */
export default function MerchantProfileTab({ wallets }: { wallets: Wallet[] }) {
  const mine = useAsync<Merchant[]>(() => merchantsApi.mine(), []);
  const [form, setForm] = useState({ name: '', category: 'OTHER' as MerchantCategory, description: '', settlementWalletId: '', referenceLabel: '', referencePattern: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async () => {
    if (!form.name.trim() || !form.settlementWalletId) return setError('Give your business a name and choose the wallet it is paid into.');
    setBusy(true);
    setError(null);
    try {
      await merchantsApi.apply({
        name: form.name.trim(),
        category: form.category,
        description: form.description.trim() || undefined,
        settlementWalletId: form.settlementWalletId,
        referenceLabel: form.referenceLabel.trim() || undefined,
        referencePattern: form.referencePattern.trim() || undefined,
      });
      setForm((f) => ({ ...f, name: '', description: '' }));
      mine.reload();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader title="Apply to accept payments" description="Customers will find you in the merchant directory once DAMP approves your application." />
        <div className="flex flex-col gap-4">
          <Field label="Business name">
            <Input value={form.name} onChange={set('name')} maxLength={80} />
          </Field>
          <Field label="Category">
            <Select value={form.category} onChange={set('category')}>
              {MERCHANT_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Description (optional)">
            <Input value={form.description} onChange={set('description')} maxLength={200} />
          </Field>
          <Field label="Paid into" hint="Payments settle to this wallet, in its currency.">
            <Select value={form.settlementWalletId} onChange={set('settlementWalletId')}>
              <option value="">Choose a wallet</option>
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {walletOptionLabel(w)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="What customers enter (optional)" hint="e.g. Invoice number. Defaults to Account number.">
            <Input value={form.referenceLabel} onChange={set('referenceLabel')} maxLength={40} />
          </Field>
          <Field label="Allowed format (optional)" hint="A regular expression, e.g. ^INV-\d{4}$. Defaults to any 1–64 characters.">
            <Input value={form.referencePattern} onChange={set('referencePattern')} maxLength={200} />
          </Field>
          {error && <Callout tone="danger">{error}</Callout>}
          <div>
            <Button onClick={submit} loading={busy}>
              Submit application
            </Button>
          </div>
        </div>
      </Card>
      <Card>
        <CardHeader title="Your applications" />
        <DataTable
          caption="Merchant applications"
          rows={mine.data}
          loading={mine.loading}
          error={mine.error ? apiErrorMessage(mine.error) : undefined}
          onRetry={mine.reload}
          rowKey={(m) => m.id}
          empty={{ title: 'No applications yet', body: 'Apply on the left to start accepting payments.' }}
          columns={[
            { key: 'name', header: 'Business', render: (m) => <span className="font-semibold text-ink">{m.name}</span> },
            { key: 'cat', header: 'Category', hideOnMobile: true, render: (m) => humanize(m.category) },
            { key: 'status', header: 'Status', align: 'right', render: (m) => <StatusBadge status={m.status} /> },
            { key: 'note', header: 'Note', hideOnMobile: true, render: (m) => <span className="text-muted">{m.reviewNote || '—'}</span> },
          ]}
        />
      </Card>
    </div>
  );
}
