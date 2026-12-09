import { useState } from 'react';
import { apiErrorMessage, parseAmountInput, walletsApi, type Currency } from '@damp/web-shared/api';
import { paymentsApi, type Invoice } from '@damp/web-shared/api/payments';
import { useAsync } from '@damp/web-shared/lib';
import { AmountInput, Button, Callout, Field, Input, MonoRef, Select } from '@damp/web-shared/ui';
import { offerable, useShowCrypto } from '../hooks/useShowCrypto';
import { useWallets } from '../hooks/useWallets';
import QrCode from './QrCode';

/** Creates a payment request. `withPayer` adds the optional payer email and expiry; without it the request is link-only. */
export default function RequestForm({ withPayer, onCreated }: { withPayer: boolean; onCreated: (request: Invoice) => void }) {
  const currencies = useAsync<Currency[]>(() => walletsApi.currencies(), []);
  const wallets = useWallets();
  const showCrypto = useShowCrypto(wallets.data);
  const [form, setForm] = useState({ amount: '', currency: 'USD', payerEmail: '', description: '', expiresInDays: '14' });
  const [amountError, setAmountError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async () => {
    const parsed = parseAmountInput(form.amount, currencies.data?.find((c) => c.code === form.currency)?.decimals ?? 2);
    if (!parsed.ok) return setAmountError(parsed.error);
    setAmountError(undefined);
    setBusy(true);
    setError(null);
    try {
      const request = await paymentsApi.createInvoice({
        kind: 'REQUEST',
        amount: parsed.value,
        currency: form.currency,
        description: form.description.trim() || undefined,
        ...(withPayer ? { payerEmail: form.payerEmail.trim() || undefined, expiresInDays: Number(form.expiresInDays) } : {}),
      });
      setForm((f) => ({ ...f, amount: '', payerEmail: '', description: '' }));
      onCreated(request);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
        <Field label="Amount" error={amountError}>
          <AmountInput currency={form.currency} value={form.amount} onChange={set('amount')} />
        </Field>
        <Field label="Currency">
          <Select value={form.currency} onChange={set('currency')}>
            {(currencies.data ? offerable(currencies.data, showCrypto).map((c) => c.code) : ['USD']).map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        </Field>
      </div>
      {withPayer && (
        <>
          <Field label="Payer email" optional hint="A DAMP user is notified in the app. Leave empty to share a link or QR code instead.">
            <Input type="email" value={form.payerEmail} onChange={set('payerEmail')} />
          </Field>
          <Field label="Expires in (days)" hint="1 to 90.">
            <Input type="number" min={1} max={90} value={form.expiresInDays} onChange={set('expiresInDays')} />
          </Field>
        </>
      )}
      <Field label="What it’s for" optional>
        <Input value={form.description} maxLength={200} onChange={set('description')} />
      </Field>
      {error && <Callout tone="danger">{error}</Callout>}
      <div>
        <Button onClick={submit} loading={busy}>
          Create request
        </Button>
      </div>
    </div>
  );
}

/** The link and QR code for a request, with a copy button. */
export function RequestShare({ request }: { request: Invoice }) {
  if (!request.payLink) return null;
  return (
    <div className="flex flex-col items-start gap-3">
      <QrCode value={request.payLink} alt={`QR code to pay ${request.amount.display}`} />
      <MonoRef value={request.payLink} truncate={false} />
      <Button size="sm" variant="secondary" onClick={() => void navigator.clipboard?.writeText(request.payLink!)}>
        Copy link
      </Button>
    </div>
  );
}
