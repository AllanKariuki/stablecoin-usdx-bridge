import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import ApplyTab from '../pages/loans/ApplyTab';
import LoanDetail from '../pages/loans/LoanDetail';
import { renderSignedIn } from '../test/auth';

const { loans, ledger } = vi.hoisted(() => ({
  loans: { products: vi.fn(), preview: vi.fn(), apply: vi.fn(), get: vi.fn(), repay: vi.fn() },
  ledger: { wallets: vi.fn() },
}));
vi.mock('@damp/web-shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@damp/web-shared/api')>();
  return { ...actual, loansApi: { ...actual.loansApi, ...loans }, ledgerApi: { ...actual.ledgerApi, ...ledger } };
});

const product = { id: 'lp_quick', name: 'Quick loan', currency: 'KES', minAmount: '1000.00', maxAmount: '50000.00', termMonthsOptions: [1, 3], aprBps: 1800, originationFeeBps: 200, lateFee: '200.00', minScore: 550 };

describe('loans', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  it('applies with the chosen product, amount, term and wallet', async () => {
    loans.products.mockResolvedValue([product]);
    loans.preview.mockResolvedValue({ currency: 'KES', aprBps: 1800, fee: '200.00', schedule: [{ seq: 1, dueDate: '2027-01-01', principalDue: '3300.00', interestDue: '150.00' }] });
    loans.apply.mockResolvedValue({ id: 'loan_1' });
    ledger.wallets.mockResolvedValue([{ id: 'w_kes', currency: 'KES', chain: '', label: 'Main', status: 'ACTIVE', balance: { amount: '5000.00', currency: 'KES', decimals: 2, display: 'KSh 5,000.00' } }]);
    renderSignedIn(
      <Routes>
        <Route path="/" element={<ApplyTab />} />
        <Route path="/loans/:loanId" element={<p>detail</p>} />
      </Routes>,
      ['customer'],
    );

    await userEvent.click(await screen.findByRole('button', { name: /Quick loan/ }));
    await userEvent.type(await screen.findByLabelText('Amount'), '10000');
    await userEvent.click(await screen.findByRole('button', { name: 'Apply' }));

    await waitFor(() => expect(loans.apply).toHaveBeenCalledWith({ productId: 'lp_quick', amount: '10000', termMonths: 1, walletId: 'w_kes' }));
  });

  it('repays with an idempotency key', async () => {
    loans.get.mockResolvedValue({
      id: 'loan_1', productId: 'lp_quick', productName: 'Quick loan', walletId: 'w_kes', currency: 'KES', principal: '10000.00', termMonths: 3, aprBps: 1800, fee: '200.00',
      payoffAmount: '10000.00', status: 'DISBURSED', scoreAtApplication: 560, decisionNote: '', approvals: 1, approvalsRequired: 1, outstandingPrincipal: '10000.00',
      nextDue: { seq: 1, dueDate: '2027-01-01', amount: '3500.00' }, createdAt: '2026-12-01T10:00:00Z', installments: [], movements: [],
    });
    loans.repay.mockResolvedValue({});
    renderSignedIn(
      <Routes>
        <Route path="/loans/:loanId" element={<LoanDetail />} />
      </Routes>,
      ['customer'],
      '/loans/loan_1',
    );

    await userEvent.click(await screen.findByRole('button', { name: 'Repay' }));
    await userEvent.click(screen.getAllByRole('button', { name: 'Repay' }).pop()!);

    await waitFor(() => expect(loans.repay).toHaveBeenCalledWith('loan_1', '3500.00', expect.stringMatching(/\S+/)));
  });

  it('offers a pay off button that fills the payoff amount', async () => {
    loans.get.mockResolvedValue({
      id: 'loan_1', productId: 'lp_quick', productName: 'Quick loan', walletId: 'w_kes', currency: 'KES', principal: '10000.00', termMonths: 3, aprBps: 1800, fee: '200.00',
      payoffAmount: '10000.00', status: 'DISBURSED', scoreAtApplication: 560, decisionNote: '', approvals: 1, approvalsRequired: 1, outstandingPrincipal: '10000.00',
      nextDue: { seq: 1, dueDate: '2027-01-01', amount: '3500.00' }, createdAt: '2026-12-01T10:00:00Z', installments: [], movements: [],
    });
    loans.repay.mockResolvedValue({});
    renderSignedIn(<Routes><Route path="/loans/:loanId" element={<LoanDetail />} /></Routes>, ['customer'], '/loans/loan_1');

    await userEvent.click(await screen.findByRole('button', { name: 'Repay' }));
    await userEvent.click(screen.getByRole('button', { name: /Pay off KES 10000.00/ }));
    await userEvent.click(screen.getAllByRole('button', { name: 'Repay' }).pop()!);
    await waitFor(() => expect(loans.repay).toHaveBeenCalledWith('loan_1', '10000.00', expect.any(String)));
  });
});
