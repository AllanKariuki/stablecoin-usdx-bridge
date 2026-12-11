import { addDecimal } from '@damp/web-shared/api';
import { paymentsApi } from '@damp/web-shared/api/payments';
import { useAsync } from '@damp/web-shared/lib';

/**
 * What M-Pesa charges on this top-up or withdrawal, and the total it makes.
 * Safaricom's fee is passed on at cost, so it is shown on the confirm step
 * before the customer commits; nothing is shown when it is nothing (or when
 * the charge cannot be fetched — the server still applies it either way).
 */
export default function MpesaCharge({ direction, amount }: { direction: 'deposit' | 'withdrawal'; amount: string }) {
  const charge = useAsync(() => paymentsApi.mpesaCharge(direction, amount).catch(() => null), [direction, amount]).data;
  if (!charge || !/[1-9]/.test(charge.fee)) return null;
  // addDecimal drops trailing zeros; KES shows two decimals.
  const [whole, frac = ''] = addDecimal(amount, charge.fee).split('.');
  return (
    <div className="flex flex-col gap-1 text-sm" data-testid="mpesa-charge">
      <p className="text-ink">{`M-Pesa charge: ${charge.currency} ${charge.fee} (Safaricom's fee, passed on at cost — DAMP adds nothing)`}</p>
      <p className="font-semibold text-navy">{`Total: ${charge.currency} ${whole}.${frac.padEnd(2, '0')}`}</p>
    </div>
  );
}
