import type { PaymentIntent } from '@damp/web-shared/api/payments';
import { Callout } from '@damp/web-shared/ui';
import { arrivedIn } from '../lib/move';

/**
 * The receipt's two withdrawal-promise facts: how long it took, and, when it
 * ran past 30 minutes, the credit we paid for being late.
 */
export default function WithdrawalPromiseNotes({ intent }: { intent: PaymentIntent }) {
  const arrived = arrivedIn(intent);
  const promise = intent.promise?.paid ? intent.promise : null;
  return (
    <>
      {arrived && (
        <p className="text-sm font-semibold text-navy" data-testid="arrived-in">
          {arrived}
        </p>
      )}
      {promise && (
        <Callout tone="info" title="This took longer than 30 minutes">
          As promised, we added {promise.creditAmount?.display}
          {promise.feeRefund ? ` and refunded the ${promise.feeRefund.display} fee` : ''} to your account.
        </Callout>
      )}
    </>
  );
}
