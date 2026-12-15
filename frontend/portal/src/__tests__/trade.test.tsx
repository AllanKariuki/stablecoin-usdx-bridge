import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Order, Wallet } from '@damp/web-shared/api';
import OrderTicket from '../components/OrderTicket';
import TradePage from '../pages/TradePage';
import { renderSignedIn } from '../test/auth';

const { orders, rates } = vi.hoisted(() => ({
  orders: { place: vi.fn(), list: vi.fn(), cancel: vi.fn() },
  rates: { rates: vi.fn(), history: vi.fn() },
}));
vi.mock('@damp/web-shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@damp/web-shared/api')>();
  return { ...actual, ordersApi: { ...actual.ordersApi, ...orders }, ratesApi: { ...actual.ratesApi, ...rates } };
});

const wallet = (patch: Partial<Wallet>): Wallet => ({
  id: 'w-1',
  accountId: `acct-${patch.id ?? 'w-1'}`,
  userId: 'u1',
  currency: 'USD',
  chain: '',
  address: '',
  status: 'ACTIVE',
  label: '',
  isDefault: true,
  balance: { amount: '1000.00', currency: 'USD', decimals: 2, display: '$1,000.00' },
  ...patch,
});
const usd = wallet({ id: 'w-usd', label: 'Main' });
const btc = wallet({ id: 'w-btc', currency: 'BTC', label: 'Savings', balance: { amount: '0.50000000', currency: 'BTC', decimals: 8, display: '0.50000000' } });

const order = (patch: Partial<Order>): Order => ({
  id: 'ord_1',
  fromWalletId: 'w-btc',
  toWalletId: 'w-usd',
  fromCurrency: 'BTC',
  toCurrency: 'USD',
  amount: '0.1',
  type: 'LIMIT',
  triggerRate: '70000',
  status: 'OPEN',
  expiresAt: null,
  filledRate: null,
  filledNet: null,
  ledgerTransactionId: null,
  failureReason: null,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  ...patch,
});

describe('trading', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.clearAllMocks();
    rates.rates.mockResolvedValue({ base: 'BTC', entries: [{ currency: 'USD', rate: '65000', status: 'OK', sources: [], at: null }] });
    rates.history.mockResolvedValue({ base: 'USD', range: '1D', series: [] });
  });

  it('placing a limit order posts the typed payload after the review step', async () => {
    orders.place.mockResolvedValue(order({}));
    renderSignedIn(<OrderTicket wallets={[usd, btc]} asset="BTC" />, ['customer']);

    await userEvent.type(screen.getByLabelText(/amount to sell/i), '0.1');
    await userEvent.type(screen.getByLabelText(/trigger rate/i), '70000');
    await userEvent.click(screen.getByRole('button', { name: 'Review order' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Place order' }));

    await waitFor(() =>
      expect(orders.place).toHaveBeenCalledWith({
        fromWalletId: 'w-btc',
        toWalletId: 'w-usd',
        fromCurrency: 'BTC',
        toCurrency: 'USD',
        amount: '0.1',
        type: 'LIMIT',
        triggerRate: '70000',
        expiresAt: undefined,
      }),
    );
  });

  it('refuses an amount above the available balance without calling the API', async () => {
    renderSignedIn(<OrderTicket wallets={[usd, btc]} asset="BTC" />, ['customer']);
    await userEvent.type(screen.getByLabelText(/amount to sell/i), '2');
    await userEvent.type(screen.getByLabelText(/trigger rate/i), '70000');
    await userEvent.click(screen.getByRole('button', { name: 'Review order' }));
    expect(await screen.findByText(/more than the 0.50000000 available/)).toBeInTheDocument();
    expect(orders.place).not.toHaveBeenCalled();
  });

  it('cancelling an open order calls the API only after the confirm', async () => {
    orders.list.mockResolvedValue([order({}), order({ id: 'ord_2', status: 'FILLED', filledRate: '70010', filledNet: '7001.00' })]);
    orders.cancel.mockResolvedValue(order({ status: 'CANCELLED' }));
    renderSignedIn(<TradePage />, ['customer']);

    await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(orders.cancel).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
    await waitFor(() => expect(orders.cancel).toHaveBeenCalledWith('ord_1'));
    expect(await screen.findByText('70010 USD/BTC')).toBeInTheDocument();
  });
});
