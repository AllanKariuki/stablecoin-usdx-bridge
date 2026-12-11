import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Invoice } from '@damp/web-shared/api/payments';
import ReceivePage from '../pages/ReceivePage';
import RequestsPage from '../pages/RequestsPage';
import { renderSignedIn } from '../test/auth';

const { ledger, wallets, payments } = vi.hoisted(() => ({
  ledger: { wallets: vi.fn() },
  wallets: { currencies: vi.fn() },
  payments: { invoices: vi.fn(), createInvoice: vi.fn(), declineInvoice: vi.fn(), voidInvoice: vi.fn() },
}));
vi.mock('qrcode', () => ({ default: { toString: vi.fn(async () => '<svg xmlns="http://www.w3.org/2000/svg"/>') } }));
vi.mock('@damp/web-shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@damp/web-shared/api')>();
  return { ...actual, ledgerApi: { ...actual.ledgerApi, ...ledger }, walletsApi: { ...actual.walletsApi, ...wallets } };
});
vi.mock('@damp/web-shared/api/payments', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@damp/web-shared/api/payments')>();
  return { ...actual, paymentsApi: { ...actual.paymentsApi, ...payments } };
});

const request = (patch: Partial<Invoice>): Invoice => ({
  id: 'inv-1',
  number: 'INV-0001',
  kind: 'REQUEST',
  amount: { amount: '25.00', currency: 'USD', decimals: 2, display: '$25.00' },
  status: 'OPEN',
  expiresAt: null,
  dueDate: null,
  description: 'Lunch',
  lineItems: [],
  payerName: '',
  payerEmail: '',
  payLink: null,
  paidAt: null,
  createdAt: '2026-12-01T00:00:00Z',
  ...patch,
});

describe('payment requests', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.clearAllMocks();
    ledger.wallets.mockResolvedValue([]);
    wallets.currencies.mockResolvedValue([{ code: 'USD', kind: 'FIAT', decimals: 2, name: 'US Dollar', nativeChain: '' }]);
  });

  it('lists sent and received requests, and declining calls the API', async () => {
    payments.invoices.mockImplementation(async (role: string) =>
      role === 'payer' ? [request({ id: 'in-1', number: 'INV-0002' })] : [request({ payerEmail: 'bob@damp.local', payLink: 'http://x/pay/t' })],
    );
    payments.declineInvoice.mockResolvedValue({ id: 'in-1', status: 'DECLINED' });
    renderSignedIn(<RequestsPage />, ['customer']);

    expect(await screen.findByText('INV-0001')).toBeInTheDocument();
    expect(payments.invoices).toHaveBeenCalledWith('issued', 'REQUEST');
    expect(screen.getByText('bob@damp.local')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: 'Received' }));
    expect(await screen.findByText('INV-0002')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Decline' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Decline request' }));
    await waitFor(() => expect(payments.declineInvoice).toHaveBeenCalledWith('in-1'));
  });

  it('receive page shows the email handle and a QR after creating a link-only request', async () => {
    payments.createInvoice.mockResolvedValue(request({ payLink: 'http://localhost:5173/pay/tok' }));
    renderSignedIn(<ReceivePage />, ['customer']);

    expect(screen.getByText('test@damp.local')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/amount/i), '25');
    await userEvent.click(screen.getByRole('button', { name: 'Create request' }));

    expect(payments.createInvoice).toHaveBeenCalledWith(expect.objectContaining({ kind: 'REQUEST', amount: '25', currency: 'USD' }));
    expect(await screen.findByAltText('QR code to pay $25.00')).toBeInTheDocument();
  });
});
