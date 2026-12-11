import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '@damp/web-shared/auth';
import type { PaymentIntent } from '@damp/web-shared/api/payments';
import IntentStatus from '../components/IntentStatus';
import ReservesPage from '../pages/ReservesPage';

const { fetchPublicReserves, fetchWithdrawalStats, paymentsApi } = vi.hoisted(() => ({
  fetchPublicReserves: vi.fn(),
  fetchWithdrawalStats: vi.fn(),
  paymentsApi: { intent: vi.fn() },
}));
vi.mock('@damp/web-shared/api/launch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@damp/web-shared/api/launch')>();
  return { ...actual, fetchPublicReserves, fetchWithdrawalStats };
});
vi.mock('@damp/web-shared/api/payments', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@damp/web-shared/api/payments')>();
  return { ...actual, paymentsApi: { ...actual.paymentsApi, ...paymentsApi } };
});

const kes = (amount: string) => ({ amount, currency: 'KES', decimals: 2, display: `KSh ${amount}` });
const settled = (patch: Partial<PaymentIntent> = {}): PaymentIntent => ({
  id: 'pi-1',
  direction: 'WITHDRAWAL',
  amount: kes('1,000.00'),
  status: 'SETTLED',
  rail: 'mpesa',
  walletId: 'w-kes',
  bankAccountId: null,
  beneficiaryId: null,
  invoiceId: null,
  description: '',
  failureReason: '',
  ledgerTxId: 'tx_1',
  customerAction: null,
  createdAt: '2026-12-08T09:00:00.000Z',
  settledAt: '2026-12-08T09:04:00.000Z',
  settledInSeconds: 240,
  promise: null,
  ...patch,
});

const renderIntent = (intent: PaymentIntent) => {
  paymentsApi.intent.mockResolvedValue(intent);
  return render(
    <MemoryRouter>
      <IntentStatus intent={intent} successTitle="Withdrawal sent" successBody="Done." onRetry={() => undefined} />
    </MemoryRouter>,
  );
};

describe('withdrawal receipt', () => {
  beforeEach(() => paymentsApi.intent.mockReset());

  it('says how long a settled withdrawal took', () => {
    renderIntent(settled());
    expect(screen.getByTestId('arrived-in')).toHaveTextContent('Arrived in 4 min');
    expect(screen.queryByText(/took longer than 30 minutes/i)).not.toBeInTheDocument();
  });

  it('calls out the promise credit and fee refund when it paid out', () => {
    renderIntent(settled({ settledInSeconds: 2100, promise: { paid: true, creditAmount: kes('100.00'), feeRefund: kes('15.00') } }));
    expect(screen.getByTestId('arrived-in')).toHaveTextContent('Arrived in 35 min');
    expect(screen.getByText(/we added KSh 100.00 and refunded the KSh 15.00 fee/i)).toBeInTheDocument();
  });

  it('shows no arrival line for a deposit', () => {
    renderIntent(settled({ direction: 'DEPOSIT' }));
    expect(screen.queryByTestId('arrived-in')).not.toBeInTheDocument();
  });
});

describe('/reserves withdrawal panel', () => {
  const renderPage = () =>
    render(
      <MemoryRouter>
        <AuthProvider>
          <ReservesPage />
        </AuthProvider>
      </MemoryRouter>,
    );

  beforeEach(() => {
    fetchPublicReserves.mockReset().mockResolvedValue({ status: 'OK', asOf: '2026-12-08T00:00:00Z', currencies: [] });
    fetchWithdrawalStats.mockReset();
  });

  it('shows median minutes, the count and the promise payout share', async () => {
    fetchWithdrawalStats.mockResolvedValue({ windowDays: 7, count: 42, medianSeconds: 190, promisePayoutShare: 0.0476 });
    renderPage();
    expect(await screen.findByText('3 min')).toBeInTheDocument();
    expect(screen.getByText('42')).toBeInTheDocument();
    expect(screen.getByText('5%')).toBeInTheDocument();
    expect(screen.getByText(/last 7 days/i)).toBeInTheDocument();
  });

  it('leaves the panel out when the figures cannot be loaded', async () => {
    fetchWithdrawalStats.mockRejectedValue(new Error('down'));
    renderPage();
    expect(await screen.findByText(/first attestation has not been published/i)).toBeInTheDocument();
    expect(screen.queryByText(/median time to arrive/i)).not.toBeInTheDocument();
  });
});
