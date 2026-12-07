import { useState } from 'react';
import { apiErrorMessage, parseAmountInput, type Wallet } from '@damp/web-shared/api';
import { referenceValid, type Merchant } from '@damp/web-shared/api/merchants';
import { paymentsApi, type ScheduleFrequency } from '@damp/web-shared/api/payments';
import { AmountInput, Button, Callout, Field, Input, Modal, Select } from '@damp/web-shared/ui';
import { walletOptionLabel } from '../../hooks/useWallets';

/** Local "now" in the shape a datetime-local input wants. */
const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

/** A recurring merchant payment: a scheduled payment whose payee is a merchant + bill reference. */
export default function SubscribeModal({ merchant, reference: initialReference = '', wallets, onClose, onCreated }: { merchant: Merchant | null; reference?: string; wallets: Wallet[]; onClose: () => void; onCreated: () => void }) {
  return (
    <Modal open={merchant !== null} onClose={onClose} title={merchant ? `Subscribe to ${merchant.name}` : ''}>
      {merchant && <SubscribeForm key={merchant.id + initialReference} {...{ merchant, initialReference, wallets, onClose, onCreated }} />}
    </Modal>
  );
}

function SubscribeForm({ merchant, initialReference, wallets, onClose, onCreated }: { merchant: Merchant; initialReference: string; wallets: Wallet[]; onClose: () => void; onCreated: () => void }) {
  const [reference, setReference] = useState(initialReference);
  const [amount, setAmount] = useState('');
  const [frequency, setFrequency] = useState<ScheduleFrequency>('MONTHLY');
  const [startAt, setStartAt] = useState(localInput(new Date(Date.now() + 3_600_000)));
  const [sourceWalletId, setSourceWalletId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The scheduler can't hold a quote, so the source wallet must be in the merchant's currency.
  const sources = wallets.filter((w) => w.currency === merchant.currency);

  const submit = async () => {
    if (!referenceValid(merchant, reference)) return setError(`Enter a valid ${merchant.referenceLabel.toLowerCase()}.`);
    const parsed = parseAmountInput(amount, 2);
    if (!parsed.ok) return setError('Enter an amount greater than zero.');
    setBusy(true);
    setError(null);
    try {
      await paymentsApi.createScheduledPayment({
        merchantId: merchant.id,
        billReference: reference,
        amount: parsed.value,
        currency: merchant.currency,
        sourceWalletId: sourceWalletId || undefined,
        frequency,
        startAt: new Date(startAt).toISOString(),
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
    <div className="flex flex-col gap-4">
      <Field label={merchant.referenceLabel}>
        <Input value={reference} onChange={(e) => setReference(e.target.value.trim())} />
      </Field>
      <Field label="Amount">
        <AmountInput currency={merchant.currency} value={amount} onChange={(e) => setAmount(e.target.value)} />
      </Field>
      <Field label="Repeats">
        <Select value={frequency} onChange={(e) => setFrequency(e.target.value as ScheduleFrequency)}>
          <option value="WEEKLY">Every week</option>
          <option value="MONTHLY">Every month</option>
        </Select>
      </Field>
      <Field label="First payment">
        <Input type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)} />
      </Field>
      <Field label="Pay from">
        <Select value={sourceWalletId} onChange={(e) => setSourceWalletId(e.target.value)}>
          <option value="">Automatic {merchant.currency} wallet</option>
          {sources.map((w) => (
            <option key={w.id} value={w.id}>
              {walletOptionLabel(w)}
            </option>
          ))}
        </Select>
      </Field>
      {error && <Callout tone="danger">{error}</Callout>}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button onClick={submit} loading={busy}>
          Subscribe
        </Button>
      </div>
    </div>
  );
}
