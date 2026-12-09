import type { PriceLock } from '@damp/web-shared/api/payments';
import type { PayFromSelection } from '../components/PayFromPicker';

/**
 * The alternative currency an invoice is being paid in, or null: a wallet that
 * pays directly but is not in the invoice's own currency is priced by a lock;
 * a conversion carries its quote instead.
 */
export const altCurrency = (source: PayFromSelection, invoiceCurrency: string): string | null =>
  source.sourceWallet && !source.convertTo && source.sourceWallet.currency !== invoiceCurrency ? source.sourceWallet.currency : null;

/** The POST /invoices/:id/pay body for the chosen source. */
export const invoicePayBody = (source: PayFromSelection, lock: PriceLock | null) => ({
  ...(source.sourceWalletId ? { sourceWalletId: source.sourceWalletId } : {}),
  ...(lock ? { priceLockId: lock.id } : source.quoteId ? { quoteId: source.quoteId, sourceAmount: source.sourceAmount } : {}),
});
