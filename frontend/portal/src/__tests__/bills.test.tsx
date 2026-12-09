import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Merchant } from '@damp/web-shared/api/merchants';
import BillsPage from '../pages/BillsPage';
import { renderSignedIn } from '../test/auth';

const { ledger, wallets, merchants, payments } = vi.hoisted(() => ({
  ledger: { wallets: vi.fn() },
  wallets: { currencies: vi.fn() },
  merchants: { list: vi.fn(), saved: vi.fn(), payments: vi.fn(), pay: vi.fn(), save: vi.fn() },
  payments: { scheduledPayments: vi.fn() },
}));
vi.mock('@damp/web-shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@damp/web-shared/api')>();
  return { ...actual, ledgerApi: { ...actual.ledgerApi, ...ledger }, walletsApi: { ...actual.walletsApi, ...wallets } };
});
vi.mock('@damp/web-shared/api/merchants', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@damp/web-shared/api/merchants')>();
  return { ...actual, merchantsApi: { ...actual.merchantsApi, ...merchants } };
});
vi.mock('@damp/web-shared/api/payments', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@damp/web-shared/api/payments')>();
  return { ...actual, paymentsApi: { ...actual.paymentsApi, ...payments } };
});

const power: Merchant = {
  id: 'mer_power',
  name: 'Kenya Power',
  category: 'UTILITIES',
  description: 'Prepaid tokens',
  currency: 'KES',
  settlementKind: 'RAIL',
  referenceLabel: 'Meter number',
  referencePattern: '^\\d{11}$',
  status: 'APPROVED',
  reviewNote: '',
  createdAt: '2026-12-01T00:00:00Z',
};

describe('bills and merchants', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.clearAllMocks();
    ledger.wallets.mockResolvedValue([]);
    wallets.currencies.mockResolvedValue([]);
    merchants.list.mockResolvedValue([power]);
    merchants.saved.mockResolvedValue([]);
    merchants.payments.mockResolvedValue([]);
    payments.scheduledPayments.mockResolvedValue([]);
  });

  it('pays a merchant with the bill reference and amount', async () => {
    merchants.pay.mockResolvedValue({ id: 'pi_1', status: 'SETTLED' });
    renderSignedIn(<BillsPage />, ['customer']);

    await userEvent.click(await screen.findByRole('button', { name: 'Pay' }));
    const reference = screen.getByLabelText('Meter number');
    await userEvent.type(reference, '123');
    // A short meter number doesn't satisfy the merchant's pattern, so review stays disabled.
    expect(screen.getByRole('button', { name: 'Review' })).toBeDisabled();
    await userEvent.type(reference, '45678901');
    await userEvent.type(screen.getByPlaceholderText('0.00'), '500');
    await userEvent.click(screen.getByRole('button', { name: 'Review' }));
    await userEvent.click(screen.getByRole('button', { name: /^Pay 500/ }));

    await waitFor(() => expect(merchants.pay).toHaveBeenCalledWith('mer_power', { billReference: '12345678901', amount: '500', currency: 'KES' }, expect.any(String)));
    expect(await screen.findByText('Payment sent')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save this merchant' })).toBeInTheDocument();
  });
});
