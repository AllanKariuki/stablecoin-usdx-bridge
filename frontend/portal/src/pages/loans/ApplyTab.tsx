import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiErrorMessage, loansApi, parseAmountInput, type LoanProduct } from '@damp/web-shared/api';
import { Can } from '@damp/web-shared/auth';
import { useAsync } from '@damp/web-shared/lib';
import { AmountInput, Button, Callout, Card, CardHeader, ErrorState, Field, Select, Skeleton } from '@damp/web-shared/ui';
import { isFrozen, useWallets, walletOptionLabel } from '../../hooks/useWallets';

export default function ApplyTab() {
  const products = useAsync(() => loansApi.products(), []);
  const [picked, setPicked] = useState<LoanProduct | null>(null);
  return (
    <Card>
      <CardHeader title="Apply for a loan" description="Pick a product, choose how much and for how long, and see the repayment schedule before you apply." />
      {products.error ? (
        <ErrorState message={apiErrorMessage(products.error)} onRetry={products.reload} />
      ) : !products.data ? (
        <Skeleton className="h-32 w-full" />
      ) : (
        <>
          <ul className="m-0 mb-6 grid list-none gap-4 p-0 sm:grid-cols-3">
            {products.data.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  aria-pressed={picked?.id === p.id}
                  onClick={() => setPicked(p)}
                  className={`flex w-full cursor-pointer flex-col gap-1 rounded-card border p-4 text-left ${picked?.id === p.id ? 'border-action bg-action-tint' : 'border-line'}`}
                >
                  <span className="font-semibold text-ink">{p.name}</span>
                  <span className="text-sm tabular-nums text-muted">{p.currency} {p.minAmount} to {p.maxAmount}</span>
                  <span className="text-sm text-muted">{p.aprBps / 100}% APR · {p.originationFeeBps / 100}% fee</span>
                  <span className="text-sm text-muted">{p.termMonthsOptions.join(' / ')} months · score {p.minScore}+</span>
                </button>
              </li>
            ))}
          </ul>
          {picked && (
            <Can anyOf={['loans:write:own']} fallback={<Callout tone="info">Your account cannot apply for loans.</Callout>}>
              <ApplyForm key={picked.id} product={picked} />
            </Can>
          )}
        </>
      )}
    </Card>
  );
}

function ApplyForm({ product }: { product: LoanProduct }) {
  const navigate = useNavigate();
  const wallets = useWallets();
  const usable = (wallets.data ?? []).filter((w) => w.currency === product.currency && !isFrozen(w));
  const [amount, setAmount] = useState('');
  const [term, setTerm] = useState(product.termMonthsOptions[0]);
  const [walletId, setWalletId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wallet = usable.find((w) => w.id === (walletId || usable[0]?.id));
  const parsed = parseAmountInput(amount, 2);
  const preview = useAsync(
    () => (parsed.ok ? loansApi.preview(product.id, parsed.value, term) : Promise.resolve(null)),
    [product.id, parsed.ok ? parsed.value : '', term],
  );

  const submit = async () => {
    if (!wallet) return setError(`You need an active ${product.currency} wallet to receive the loan.`);
    if (!parsed.ok) return setError(parsed.error);
    setBusy(true);
    setError(null);
    try {
      const loan = await loansApi.apply({ productId: product.id, amount: parsed.value, termMonths: term, walletId: wallet.id });
      navigate(`/loans/${encodeURIComponent(loan.id)}`);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex max-w-xl flex-col gap-4">
      <Field label="Amount"><AmountInput currency={product.currency} value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
      <Field label="Term">
        <Select value={term} onChange={(e) => setTerm(Number(e.target.value))}>
          {product.termMonthsOptions.map((m) => <option key={m} value={m}>{m} month{m === 1 ? '' : 's'}</option>)}
        </Select>
      </Field>
      <Field label="Pay out to and repay from">
        <Select value={wallet?.id ?? ''} onChange={(e) => setWalletId(e.target.value)}>
          {usable.map((w) => <option key={w.id} value={w.id}>{walletOptionLabel(w)}</option>)}
        </Select>
      </Field>
      {preview.data && (
        <div>
          <p className="mb-2 text-sm text-muted">Origination fee {product.currency} {preview.data.fee}, taken from the payout.</p>
          <table className="w-full text-sm tabular-nums">
            <caption className="sr-only">Repayment schedule preview</caption>
            <thead><tr className="text-left text-subtle"><th>#</th><th>Due</th><th>Principal</th><th>Interest</th></tr></thead>
            <tbody>
              {preview.data.schedule.map((r) => (
                <tr key={r.seq}><td>{r.seq}</td><td>{r.dueDate}</td><td>{r.principalDue}</td><td>{r.interestDue}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {parsed.ok && preview.error != null && <Callout tone="danger">{apiErrorMessage(preview.error)}</Callout>}
      {error && <Callout tone="danger">{error}</Callout>}
      <div><Button onClick={submit} loading={busy}>Apply</Button></div>
    </div>
  );
}
