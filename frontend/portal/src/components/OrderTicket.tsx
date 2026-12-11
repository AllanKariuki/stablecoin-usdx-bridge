import { useMemo, useState } from 'react';
import { ArrowRightLeft } from 'lucide-react';
import { apiErrorMessage, compareDecimal, divDecimal, ordersApi, parseAmountInput, ratesApi, type OrderType, type Wallet } from '@damp/web-shared/api';
import { useAsync } from '@damp/web-shared/lib';
import { AmountInput, Button, Callout, ConfirmDialog, Field, Input, LinkButton, Segmented, Select, toast } from '@damp/web-shared/ui';
import { isFrozen, walletOptionLabel } from '../hooks/useWallets';

type Kind = 'MARKET' | OrderType;

const EXPIRIES = [
  { value: '', label: 'Good till cancelled' },
  { value: '1', label: '1 day' },
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
];

/**
 * The order ticket: "Sell <wallet> for <wallet>" as a market swap (handed to
 * the Convert flow, not reimplemented), or a limit/stop order that sets the
 * funds aside until the rate crosses the trigger. The trigger is in units of
 * the to currency per one from currency — the direction the live rate is
 * shown in. USD-X is left out: FX never prices it.
 */
export default function OrderTicket({ wallets, asset, onPlaced }: { wallets: Wallet[]; asset: string; onPlaced?: () => void }) {
  const usable = useMemo(() => wallets.filter((w) => !isFrozen(w) && w.currency !== 'USDX'), [wallets]);
  const [fromId, setFromId] = useState(() => (usable.find((w) => w.currency === asset) ?? usable[0])?.id ?? '');
  const [toId, setToId] = useState(() => {
    const from = usable.find((w) => w.currency === asset) ?? usable[0];
    return (usable.find((w) => w.currency === 'USD' && w.currency !== from?.currency) ?? usable.find((w) => w.currency !== from?.currency))?.id ?? '';
  });
  const [kind, setKind] = useState<Kind>('LIMIT');
  const [amount, setAmount] = useState('');
  const [trigger, setTrigger] = useState('');
  const [expiry, setExpiry] = useState('');
  const [errors, setErrors] = useState<{ amount?: string; trigger?: string }>({});
  const [confirming, setConfirming] = useState<{ amount: string } | null>(null);

  const from = usable.find((w) => w.id === fromId);
  const targets = usable.filter((w) => w.currency !== from?.currency);
  const to = targets.find((w) => w.id === toId) ?? targets[0];
  const board = useAsync(() => (from ? ratesApi.rates(from.currency) : Promise.resolve(undefined)), [from?.currency]);
  const live = board.data?.entries.find((e) => e.currency === to?.currency)?.rate;

  if (!from || !to) {
    return <Callout tone="info" title="You need two wallets to trade">Open wallets in two different currencies (USD-X can’t be traded) to place an order.</Callout>;
  }

  const review = () => {
    const next: typeof errors = {};
    const parsed = parseAmountInput(amount, from.balance.decimals);
    if (!parsed.ok) next.amount = parsed.error;
    else if (compareDecimal(parsed.value, from.balance.amount) > 0) next.amount = `That is more than the ${from.balance.display} available.`;
    if (!/^\d+(\.\d+)?$/.test(trigger.trim()) || /^0*(\.0*)?$/.test(trigger.trim())) next.trigger = 'Enter a rate above zero.';
    setErrors(next);
    if (!next.amount && !next.trigger && parsed.ok) setConfirming({ amount: parsed.value });
  };

  const place = async () => {
    try {
      await ordersApi.place({
        fromWalletId: from.id,
        toWalletId: to.id,
        fromCurrency: from.currency,
        toCurrency: to.currency,
        amount: confirming!.amount,
        type: kind as OrderType,
        triggerRate: trigger.trim(),
        expiresAt: expiry ? new Date(Date.now() + Number(expiry) * 86_400_000).toISOString() : undefined,
      });
    } catch (err) {
      throw new Error(apiErrorMessage(err));
    }
    toast('Order placed.');
    setAmount('');
    setTrigger('');
    onPlaced?.();
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
        <Field label="Sell">
          <Select value={from.id} onChange={(e) => setFromId(e.target.value)}>
            {usable.map((w) => (
              <option key={w.id} value={w.id}>{walletOptionLabel(w)}</option>
            ))}
          </Select>
        </Field>
        <ArrowRightLeft className="mb-3 hidden size-4 text-muted sm:block" aria-hidden />
        <Field label="For">
          <Select value={to.id} onChange={(e) => setToId(e.target.value)}>
            {targets.map((w) => (
              <option key={w.id} value={w.id}>{walletOptionLabel(w)}</option>
            ))}
          </Select>
        </Field>
      </div>

      <Segmented
        label="Order type"
        value={kind}
        onChange={setKind}
        options={[
          { value: 'MARKET', label: 'Market' },
          { value: 'LIMIT', label: 'Limit' },
          { value: 'STOP', label: 'Stop' },
        ]}
      />

      {kind === 'MARKET' ? (
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-muted">A market order is a straight conversion at the live rate, done on the Convert screen.</p>
          <LinkButton to={`/convert?from=${from.id}&to=${to.currency}`}>Convert now</LinkButton>
        </div>
      ) : (
        <>
          <Field label={`Amount to sell (${from.currency})`} error={errors.amount}>
            <AmountInput currency={from.currency} value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
          <Field
            label={`Trigger rate (${to.currency} per 1 ${from.currency})`}
            error={errors.trigger}
            hint={
              <>
                {live ? `Live rate: 1 ${from.currency} ≈ ${divDecimal(live, '1', 8)} ${to.currency}. ` : ''}
                {kind === 'LIMIT'
                  ? `Fills when you would get at least this many ${to.currency} per ${from.currency}.`
                  : `Fills when the rate falls to this or lower, to limit a loss.`}
              </>
            }
          >
            <Input inputMode="decimal" autoComplete="off" value={trigger} onChange={(e) => setTrigger(e.target.value)} />
          </Field>
          <Field label="Expires">
            <Select value={expiry} onChange={(e) => setExpiry(e.target.value)}>
              {EXPIRIES.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </Select>
          </Field>
          <Button onClick={review}>Review order</Button>
        </>
      )}

      <ConfirmDialog
        open={confirming !== null}
        onClose={() => setConfirming(null)}
        title={`Place ${kind.toLowerCase()} order?`}
        confirmLabel="Place order"
        consequence={`${confirming?.amount ?? ''} ${from.currency} is set aside, and no longer in your balance, until the order fills, is cancelled or expires.`}
        onConfirm={place}
      >
        <p className="text-sm text-ink">
          Sell {confirming?.amount} {from.currency} for {to.currency} when the rate is {kind === 'LIMIT' ? 'at least' : 'at most'} {trigger.trim()} {to.currency} per {from.currency}.
        </p>
      </ConfirmDialog>
    </div>
  );
}
