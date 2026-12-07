import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ScheduledPayment } from '@damp/web-shared/api/payments';
import ScheduledTab from '../pages/payments/ScheduledTab';
import { renderSignedIn } from '../test/auth';

const { ledger, payments } = vi.hoisted(() => ({
  ledger: { wallets: vi.fn() },
  payments: { scheduledPayments: vi.fn(), beneficiaries: vi.fn(), cancelScheduledPayment: vi.fn(), pauseScheduledPayment: vi.fn(), resumeScheduledPayment: vi.fn(), scheduledPayment: vi.fn() },
}));
vi.mock('@damp/web-shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@damp/web-shared/api')>();
  return { ...actual, ledgerApi: { ...actual.ledgerApi, ...ledger } };
});
vi.mock('@damp/web-shared/api/payments', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@damp/web-shared/api/payments')>();
  return { ...actual, paymentsApi: { ...actual.paymentsApi, ...payments } };
});

const schedule = (patch: Partial<ScheduledPayment> = {}): ScheduledPayment => ({
  id: 'sch_1',
  beneficiaryId: 'ben_1',
  amount: { amount: '50.00', currency: 'USD', decimals: 2, display: '$50.00' },
  sourceWalletId: null,
  description: '',
  frequency: 'MONTHLY',
  intervalDays: null,
  nextRunAt: '2027-01-01T09:00:00Z',
  endAt: null,
  remainingRuns: null,
  runsDone: 0,
  status: 'ACTIVE',
  createdAt: '2026-12-01T00:00:00Z',
  ...patch,
});

describe('scheduled payments', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.clearAllMocks();
    ledger.wallets.mockResolvedValue([]);
    payments.beneficiaries.mockResolvedValue([{ id: 'ben_1', name: 'Landlord', kind: 'WALLET', bankId: null, accountRef: 'l@x.co', currency: 'USD', targetPartyId: 'p2' }]);
    payments.scheduledPayments.mockResolvedValue([schedule()]);
  });

  it('lists schedules and cancelling calls the API after confirming', async () => {
    payments.cancelScheduledPayment.mockResolvedValue(schedule({ status: 'CANCELLED' }));
    renderSignedIn(<ScheduledTab />, ['customer']);

    expect(await screen.findByText('Landlord')).toBeInTheDocument();
    expect(screen.getByText('Every month')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(payments.cancelScheduledPayment).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel schedule' }));
    await waitFor(() => expect(payments.cancelScheduledPayment).toHaveBeenCalledWith('sch_1'));
  });
});
