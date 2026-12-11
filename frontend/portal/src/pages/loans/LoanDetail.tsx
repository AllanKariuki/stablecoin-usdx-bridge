import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { apiErrorMessage, loansApi, newIdempotencyKey, parseAmountInput, type LoanDetail as Detail } from '@damp/web-shared/api';
import { Can } from '@damp/web-shared/auth';
import { formatDateTime, useAsync } from '@damp/web-shared/lib';
import { AmountInput, Button, Callout, Card, CardHeader, ErrorState, Field, Modal, Skeleton, StatusBadge } from '@damp/web-shared/ui';

export default function LoanDetail() {
  const { loanId = '' } = useParams();
  const loan = useAsync(() => loansApi.get(loanId), [loanId]);
  const [repaying, setRepaying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loan.error) return <ErrorState message={apiErrorMessage(loan.error)} onRetry={loan.reload} />;
  if (!loan.data) return <Skeleton className="h-48 w-full" />;
  const l = loan.data;

  return (
    <>
      <Card>
        <CardHeader
          title={`${l.productName} · ${l.currency} ${l.principal}`}
          description={`${l.termMonths} months at ${l.aprBps / 100}% APR · origination fee ${l.currency} ${l.fee}`}
          actions={<StatusBadge status={l.status} />}
        />
        {l.status === 'APPLIED' && <p className="mb-3 text-sm text-muted">Waiting for review ({l.approvals} of {l.approvalsRequired} approvals).</p>}
        {l.decisionNote && <Callout tone="info">{l.decisionNote}</Callout>}
        {error && <Callout tone="danger">{error}</Callout>}
        <p className="my-3 text-sm tabular-nums text-muted">Outstanding principal {l.currency} {l.outstandingPrincipal}</p>
        <Can anyOf={['loans:write:own']}>
          <div className="flex gap-2">
            {l.status === 'DISBURSED' && <Button onClick={() => setRepaying(true)}>Repay</Button>}
            {l.status === 'APPLIED' && (
              <Button
                variant="secondary"
                onClick={async () => {
                  try {
                    await loansApi.cancel(l.id);
                    loan.reload();
                  } catch (err) {
                    setError(apiErrorMessage(err));
                  }
                }}
              >
                Cancel application
              </Button>
            )}
          </div>
        </Can>
      </Card>

      {l.installments.length > 0 && (
        <Card className="mt-4">
          <CardHeader title="Schedule" />
          <table className="w-full text-sm tabular-nums">
            <caption className="sr-only">Repayment schedule</caption>
            <thead><tr className="text-left text-subtle"><th>#</th><th>Due</th><th>Principal</th><th>Interest</th><th>Late fee</th><th>Paid</th><th>Status</th></tr></thead>
            <tbody>
              {l.installments.map((i) => (
                <tr key={i.seq}>
                  <td>{i.seq}</td>
                  <td>{i.dueDate}</td>
                  <td>{i.principalDue}</td>
                  <td>{i.interestDue}</td>
                  <td>{i.feeDue}</td>
                  <td>{(Number(i.paidPrincipal) + Number(i.paidInterest) + Number(i.paidFee)).toFixed(2)}</td>
                  <td><StatusBadge status={i.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {l.movements.length > 0 && (
        <Card className="mt-4">
          <CardHeader title="Ledger movements" />
          <ul className="m-0 flex list-none flex-col gap-2 p-0 text-sm">
            {l.movements.map((m) => (
              <li key={m.id} className="flex justify-between gap-3">
                <span>{m.description || m.type}</span>
                <span className="text-muted">{formatDateTime(m.createdAt)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {repaying && <RepayModal loan={l} onClose={() => setRepaying(false)} onDone={loan.reload} />}
    </>
  );
}

/** The idempotency key is made when the modal opens and reused if the submit is retried. */
function RepayModal({ loan, onClose, onDone }: { loan: Detail; onClose: () => void; onDone: () => void }) {
  const [key] = useState(newIdempotencyKey);
  const [amount, setAmount] = useState(loan.nextDue?.amount ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const parsed = parseAmountInput(amount, 2);
    if (!parsed.ok) return setError(parsed.error);
    setBusy(true);
    setError(null);
    try {
      await loansApi.repay(loan.id, parsed.value, key);
      onDone();
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={busy ? () => undefined : onClose}
      title="Repay loan"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={submit} loading={busy}>Repay</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted">Paid from your wallet: late fees first, then interest, then principal, oldest installment first. Paying early only costs the interest already due.</p>
        <Field label="Amount"><AmountInput currency={loan.currency} value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <div><Button variant="ghost" size="sm" onClick={() => setAmount(loan.payoffAmount)}>Pay off {loan.currency} {loan.payoffAmount}</Button></div>
        {error && <Callout tone="danger">{error}</Callout>}
      </div>
    </Modal>
  );
}
