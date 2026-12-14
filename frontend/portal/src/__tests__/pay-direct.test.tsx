import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import type { QuotePreview, Wallet } from '@damp/web-shared/api';
import type { Invoice, PaymentIntent, PriceLock, PublicInvoice } from '@damp/web-shared/api/payments';
import PayFromPicker from '../components/PayFromPicker';
import PayInvoicePage from '../pages/PayInvoicePage';
import { renderSignedIn } from '../test/auth';

const { ledger, fx, payments, resolvePaymentLink } = vi.hoisted(() => ({
  ledger: { wallets: vi.fn() },
  fx: { quote: vi.fn() },
  payments: { invoices: vi.fn(), payInvoice: vi.fn(), priceLock: vi.fn(), intent: vi.fn() },
  resolvePaymentLink: vi.fn(),
}));
vi.mock('@damp/web-shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@damp/web-shared/api')>();
  return { ...actual, ledgerApi: { ...actual.ledgerApi, ...ledger }, fxApi: { ...actual.fxApi, ...fx } };
});
vi.mock('@damp/web-shared/api/payments', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@damp/web-shared/api/payments')>();
  return { ...actual, paymentsApi: { ...actual.paymentsApi, ...payments }, resolvePaymentLink };
});

const wallet = (id: string, currency: string, label: string, chain = ''): Wallet => ({
  id,
  accountId: `acct-${id}`,
  userId: 'u1',
  currency,
  chain,
  address: '',
  status: 'ACTIVE',
  label,
  isDefault: false,
  balance: { amount: '1000.00', currency, decimals: 2, display: `1,000.00 ${currency}` },
});
const usd = wallet('w-usd', 'USD', 'Main');
const kes = wallet('w-kes', 'KES', 'Shilling');
const eur = wallet('w-eur', 'EUR', 'Savings');
const btc = wallet('w-btc', 'BTC', 'Coin');

const money = (amount: string, currency: string) => ({ amount, currency, decimals: 2, display: `${amount} ${currency}` });

describe('PayFromPicker: pay directly, convert only on request', () => {
  beforeEach(() => fx.quote.mockReset());
  afterEach(() => {
    window.RUNTIME_CONFIG = undefined;
  });

  const picker = (wallets: Wallet[]) =>
    renderSignedIn(<PayFromPicker wallets={wallets} targetCurrency="USD" acceptedCurrencies={['KES']} targetAmount="100.00" onChange={() => undefined} />);

  it('lists wallets that pay directly first, selects none, and quotes nothing until a convert option is chosen', async () => {
    fx.quote.mockResolvedValue({ quoteId: 'q1', route: 'FX', from: 'EUR', to: 'USD', amount: '108.00', rate: '0.92', fee: '1.00', net: '100.00', expiresAt: null, amountSide: 'TO', spreadBps: 100 } satisfies QuotePreview);
    picker([eur, usd, kes]);

    const radios = await screen.findAllByRole('radio');
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'false', 'false']);
    // Direct wallets (the payee's currency, then one it accepts) precede the convertible one.
    expect(radios.map((r) => r.textContent)).toEqual([expect.stringContaining('Main'), expect.stringContaining('Shilling'), expect.stringContaining('Savings')]);
    expect(screen.getByText('Pays directly')).toBeInTheDocument();
    expect(screen.getByText('Convert and pay (1%)')).toBeInTheDocument();

    await userEvent.click(radios[0]);
    await userEvent.click(radios[1]);
    expect(fx.quote).not.toHaveBeenCalled();

    await userEvent.click(radios[2]);
    await waitFor(() => expect(fx.quote).toHaveBeenCalledWith({ fromWalletId: 'w-eur', toCurrency: 'USD', amount: '100.00', amountSide: 'TO' }), { timeout: 3000 });
  });

  it('hides crypto wallets when the crypto module is off', async () => {
    window.RUNTIME_CONFIG = { VITE_DISABLED_FEATURES: 'crypto' };
    picker([usd, btc]);
    await screen.findByRole('radio', { name: /Main/ });
    expect(screen.queryByRole('radio', { name: /Coin/ })).not.toBeInTheDocument();
  });
});

describe('paying an invoice in an alternative currency', () => {
  const publicInvoice: PublicInvoice = { id: 'inv-1', number: 'INV-1', amount: money('100.00', 'USD'), description: '', dueDate: null, lineItems: [], payerName: '', acceptedCurrencies: ['EUR'] };
  const payable = { id: 'inv-1', number: 'INV-1', status: 'OPEN' } as Invoice;
  const lock = (): PriceLock => ({ id: 'pl-1', invoiceId: 'inv-1', amount: money('92.50', 'EUR'), rate: '0.925', expiresAt: new Date(Date.now() + 120_000).toISOString() });

  beforeEach(() => {
    Object.values(payments).forEach((fn) => fn.mockReset());
    Object.values(fx).forEach((fn) => fn.mockReset());
    resolvePaymentLink.mockReset().mockResolvedValue(publicInvoice);
    payments.invoices.mockResolvedValue([payable]);
    payments.priceLock.mockResolvedValue(lock());
    payments.payInvoice.mockResolvedValue({ id: 'pi-1', status: 'SETTLED' } as PaymentIntent);
    ledger.wallets.mockReset().mockResolvedValue([usd, eur]);
    sessionStorage.clear();
  });

  it('locks a price with a countdown, then pays with the lock instead of a quote', async () => {
    renderSignedIn(
      <Routes>
        <Route path="/pay/:payToken" element={<PayInvoicePage />} />
      </Routes>,
      ['customer'],
      '/pay/tok',
    );

    // EUR is accepted by the invoice, so it pays directly (no conversion quote).
    await userEvent.click(await screen.findByRole('radio', { name: /Savings/ }));

    expect(await screen.findByRole('button', { name: /^Pay 92\.50 EUR/ })).toBeEnabled();
    expect(screen.getByText(/rate locked for 2 min/)).toBeInTheDocument();
    expect(screen.getByText(/Price valid for 2:00/)).toBeInTheDocument();
    expect(payments.priceLock).toHaveBeenCalledWith('inv-1', 'EUR');
    expect(fx.quote).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: /^Pay 92\.50 EUR/ }));
    await waitFor(() => expect(payments.payInvoice).toHaveBeenCalledTimes(1));
    expect(payments.payInvoice.mock.calls[0][2]).toEqual({ sourceWalletId: 'w-eur', priceLockId: 'pl-1' });
  });
});
