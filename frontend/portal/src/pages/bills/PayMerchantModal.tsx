import { useMemo, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { apiErrorMessage, newIdempotencyKey, parseAmountInput, walletsApi, type Currency, type Wallet } from '@damp/web-shared/api';
import { merchantsApi, referenceValid, type Merchant } from '@damp/web-shared/api/merchants';
import type { PaymentIntent } from '@damp/web-shared/api/payments';
import { useAsync } from '@damp/web-shared/lib';
import { AmountInput, Button, Callout, Field, Input, KeyValueList, Modal, MonoRef, StatusBadge } from '@damp/web-shared/ui';
import ConvertingTracker from '../../components/ConvertingTracker';
import PayFromPicker, { type PayFromSelection } from '../../components/PayFromPicker';

/**
 * Pay a merchant: reference, amount and source wallet, then confirm. A RAIL
 * biller is paid over one currency, so only wallets in the merchant's
 * currency can fund it; a company merchant takes any wallet through the same
 * quote-pinned conversion as send.
 */
export default function PayMerchantModal({
  merchant,
  reference: initialReference = '',
  wallets,
  saved,
  onClose,
  onSaved,
}: {
  merchant: Merchant | null;
  reference?: string;
  wallets: Wallet[];
  /** Whether this merchant + reference is already saved. */
  saved: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  // Remounted per merchant by the parent, so local state starts fresh each time.
  return (
    <Modal open={merchant !== null} onClose={onClose} title={merchant ? `Pay ${merchant.name}` : ''}>
      {merchant && <PayForm key={merchant.id + initialReference} {...{ merchant, initialReference, wallets, saved, onClose, onSaved }} />}
    </Modal>
  );
}

function PayForm({ merchant, initialReference, wallets, saved, onClose, onSaved }: { merchant: Merchant; initialReference: string; wallets: Wallet[]; saved: boolean; onClose: () => void; onSaved: () => void }) {
  const currencies = useAsync<Currency[]>(() => walletsApi.currencies(), []);
  const [reference, setReference] = useState(initialReference);
  const [amount, setAmount] = useState('');
  const [source, setSource] = useState<PayFromSelection>({});
  const [step, setStep] = useState<'form' | 'confirm' | 'result'>('form');
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PaymentIntent | null>(null);
  const [savedNow, setSavedNow] = useState(saved);

  const decimals = currencies.data?.find((c) => c.code === merchant.currency)?.decimals ?? 2;
  const parsed = useMemo(() => (amount ? parseAmountInput(amount, decimals) : ({ ok: false } as const)), [amount, decimals]);
  const amountOk = parsed.ok ? parsed.value : null;
  const refOk = referenceValid(merchant, reference);
  const disabledCurrencies = useMemo(
    () => (merchant.settlementKind === 'RAIL' ? new Set(wallets.map((w) => w.currency).filter((c) => c !== merchant.currency)) : undefined),
    [merchant, wallets],
  );
  const sourceWallet = source.sourceWallet;
  const needsQuote = Boolean(sourceWallet && sourceWallet.currency !== merchant.currency && !(sourceWallet.currency === 'USDX' && merchant.currency === 'USD'));
  const ready = refOk && amountOk !== null && (!needsQuote || Boolean(source.quoteId));

  const pay = async () => {
    setBusy(true);
    setError(null);
    try {
      const intent = await merchantsApi.pay(
        merchant.id,
        {
          billReference: reference,
          amount: amountOk!,
          ...(source.sourceWalletId ? { sourceWalletId: source.sourceWalletId } : {}),
          ...(source.quoteId ? { quoteId: source.quoteId, sourceAmount: source.sourceAmount } : {}),
        },
        key,
      );
      setResult(intent);
      setStep('result');
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    try {
      await merchantsApi.save({ merchantId: merchant.id, billReference: reference });
      setSavedNow(true);
      onSaved();
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  };

  if (step === 'result' && result) {
    return result.status.toUpperCase() === 'CONVERTING' ? (
      <ConvertingTracker intent={result} />
    ) : (
      <div className="flex flex-col items-start gap-4" role="status">
        <span className="grid size-14 place-items-center rounded-[18px] bg-cyan-tint text-cyan-ink">
          <CheckCircle2 className="size-7" aria-hidden />
        </span>
        <h3 className="text-xl font-extrabold tracking-tight text-navy">Payment sent</h3>
        <KeyValueList className="w-full" items={[{ label: 'Status', value: <StatusBadge status={result.status} /> }, { label: 'Reference', value: <MonoRef value={result.id} /> }]} />
        {error && <Callout tone="danger">{error}</Callout>}
        <div className="flex gap-2">
          {!savedNow && (
            <Button variant="secondary" onClick={save}>
              Save this merchant
            </Button>
          )}
          <Button onClick={onClose}>Done</Button>
        </div>
      </div>
    );
  }

  if (step === 'confirm') {
    return (
      <div className="flex flex-col gap-4">
        <KeyValueList
          items={[
            { label: 'Merchant', value: merchant.name },
            { label: merchant.referenceLabel, value: reference },
            { label: 'Amount', value: `${amountOk} ${merchant.currency}` },
            { label: 'Paid from', value: sourceWallet ? `${sourceWallet.label || sourceWallet.currency} (${sourceWallet.currency})` : `Automatic ${merchant.currency} wallet` },
          ]}
        />
        {error && <Callout tone="danger">{error}</Callout>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setStep('form')} disabled={busy}>
            Back
          </Button>
          <Button onClick={pay} loading={busy}>
            Pay {amountOk} {merchant.currency}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Field label={merchant.referenceLabel} error={reference && !refOk ? `Doesn’t look like a valid ${merchant.referenceLabel.toLowerCase()}` : undefined}>
        <Input value={reference} onChange={(e) => setReference(e.target.value.trim())} />
      </Field>
      <Field label="Amount">
        <AmountInput currency={merchant.currency} value={amount} onChange={(e) => setAmount(e.target.value)} />
      </Field>
      <PayFromPicker wallets={wallets} targetCurrency={merchant.currency} targetAmount={amountOk} disabledCurrencies={disabledCurrencies} onChange={setSource} />
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button
          disabled={!ready}
          onClick={() => {
            setKey(newIdempotencyKey());
            setError(null);
            setStep('confirm');
          }}
        >
          Review
        </Button>
      </div>
    </div>
  );
}
