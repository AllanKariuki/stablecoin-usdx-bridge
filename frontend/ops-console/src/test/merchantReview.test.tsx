import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@damp/web-shared/auth';
import { merchantsApi, type Merchant } from '@damp/web-shared/api/merchants';
import MerchantReview from '../pages/admin/MerchantReview';

const b64url = (value: object) => btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const merchant: Merchant = {
  id: 'mer_1',
  name: 'Acme Ltd',
  category: 'SHOPPING',
  description: '',
  currency: 'USD',
  settlementKind: 'WALLET',
  referenceLabel: 'Order number',
  referencePattern: '^.{1,64}$',
  status: 'PENDING',
  reviewNote: '',
  createdAt: '2026-12-01T10:00:00Z',
};

beforeEach(() => {
  const token = [b64url({ alg: 'none' }), b64url({ sub: 'staff-1', exp: Math.floor(Date.now() / 1000) + 3600, realm_access: { roles: ['admin'] } }), 'sig'].join('.');
  sessionStorage.setItem('damp.access_token', token);
});

afterEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('merchant review', () => {
  it('approves a pending application', async () => {
    vi.spyOn(merchantsApi, 'review').mockResolvedValue({ merchants: [merchant], foundingPlaces: { used: 3, max: 50 } });
    const approve = vi.spyOn(merchantsApi, 'approve').mockResolvedValue({ ...merchant, status: 'APPROVED' });
    render(
      <MemoryRouter>
        <AuthProvider>
          <MerchantReview />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Acme Ltd')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(approve).toHaveBeenCalledWith('mer_1'));
  });

  it('shows the founding places used and changes a merchant\'s tier through the API', async () => {
    const approved: Merchant = { ...merchant, status: 'APPROVED', feeTier: 'STARTER', foundingUntil: null };
    vi.spyOn(merchantsApi, 'review').mockResolvedValue({ merchants: [approved], foundingPlaces: { used: 3, max: 50 } });
    const setTier = vi.spyOn(merchantsApi, 'setTier').mockResolvedValue({ ...approved, feeTier: 'FOUNDING', foundingPlaces: { used: 4, max: 50 } });
    render(
      <MemoryRouter>
        <AuthProvider>
          <MerchantReview />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('3 of 50 founding places used')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Fee tier for Acme Ltd'), { target: { value: 'FOUNDING' } });
    await waitFor(() => expect(setTier).toHaveBeenCalledWith('mer_1', 'FOUNDING'));
  });
});
