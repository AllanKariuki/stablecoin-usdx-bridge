import { useState } from 'react';
import { featureEnabled } from '@damp/web-shared';
import { apiErrorMessage, type Wallet } from '@damp/web-shared/api';
import { MERCHANT_CATEGORIES, merchantsApi, type Merchant, type MerchantCategory } from '@damp/web-shared/api/merchants';
import { humanize, useAsync } from '@damp/web-shared/lib';
import { Button, Callout, Card, CardHeader, DataTable, Field, Input, Select, StatusBadge } from '@damp/web-shared/ui';
import { walletOptionLabel } from '../../hooks/useWallets';
import { walletSection } from '../../lib/currency';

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
      {(mine.data ?? []).filter((m) => m.settlementKind === 'WALLET').map((m) => (
        <AcceptedCurrencies key={m.id} merchant={m} wallets={wallets} onChanged={mine.reload} />
      ))}
    </div>
  );
}

/** The currencies a company takes, each settling into a wallet of its own: customers can pay in any of them directly. */
function AcceptedCurrencies({ merchant, wallets, onChanged }: { merchant: Merchant; wallets: Wallet[]; onChanged: () => void }) {
  const [walletId, setWalletId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const accepted = merchant.acceptedCurrencies ?? [];
  const options = wallets.filter((w) => featureEnabled('crypto') || walletSection(w) !== 'crypto');

  const add = async () => {
    setBusy(true);
    setError(null);
    try {
      await merchantsApi.acceptCurrency(merchant.id, walletId);
      setWalletId('');
      onChanged();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader title={`${merchant.name}: accepted currencies`} description="Customers pay in any of these directly and you keep what you receive — no conversion." />
      <div className="flex flex-col gap-4">
        <ul className="grid gap-1.5 text-sm">
          {accepted.map((a) => {
            const w = wallets.find((x) => x.id === a.settlementWalletId);
            return (
              <li key={a.currency} className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2">
                <span className="font-semibold text-ink">{a.currency}</span>
                <span className="text-muted">{w ? walletOptionLabel(w) : 'Settles to your wallet'}</span>
              </li>
            );
          })}
        </ul>
        <Field label="Accept another currency" hint="Choose the wallet it settles into. A currency already listed moves to the wallet you choose.">
          <Select value={walletId} onChange={(e) => setWalletId(e.target.value)}>
            <option value="">Choose a wallet</option>
            {options.map((w) => (
              <option key={w.id} value={w.id}>
                {walletOptionLabel(w)}
              </option>
            ))}
          </Select>
        </Field>
        {error && <Callout tone="danger">{error}</Callout>}
        <div>
          <Button onClick={add} loading={busy} disabled={!walletId}>
            Accept currency
          </Button>
        </div>
      </div>
    </Card>
  );
}
