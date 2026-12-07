import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@damp/web-shared/auth';
import { loansApi, type Loan } from '@damp/web-shared/api/loans';
import Underwriting from '../pages/compliance/Underwriting';

const b64url = (value: object) => btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const loan: Loan = {
  id: 'loan_1',
  productId: 'lp_salary',
  productName: 'Salary advance',
  walletId: 'w1',
  currency: 'KES',
  principal: '150000.00',
  termMonths: 12,
  aprBps: 1400,
  fee: '2250.00',
  status: 'APPLIED',
  scoreAtApplication: 700,
  decisionNote: '',
  approvals: 1,
  approvalsRequired: 2,
  outstandingPrincipal: '150000.00',
  nextDue: null,
  createdAt: '2026-12-01T10:00:00Z',
};

beforeEach(() => {
  const token = [b64url({ alg: 'none' }), b64url({ sub: 'staff-1', exp: Math.floor(Date.now() / 1000) + 3600, realm_access: { roles: ['compliance'] } }), 'sig'].join('.');
  sessionStorage.setItem('damp.access_token', token);
});

afterEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('underwriting', () => {
  it('shows the approval count and approves through the API', async () => {
    vi.spyOn(loansApi, 'review').mockResolvedValue([loan]);
    const approve = vi.spyOn(loansApi, 'approve').mockResolvedValue({ ...loan, approvals: 2 });
    render(
      <MemoryRouter>
        <AuthProvider>
          <Underwriting />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('1 of 2 approvals')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(approve).toHaveBeenCalledWith('loan_1'));
  });
});
