import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router-dom';
import type { Charge, Merchant } from '@damp/web-shared/api/merchants';
import PosPage from '../pages/PosPage';
import ScanPage from '../pages/ScanPage';
import { renderSignedIn } from '../test/auth';

const { merchants } = vi.hoisted(() => ({ merchants: { mine: vi.fn(), createCharge: vi.fn(), getCharge: vi.fn(), listCharges: vi.fn() } }));
vi.mock('qrcode', () => ({ default: { toString: vi.fn(async () => '<svg xmlns="http://www.w3.org/2000/svg"/>') } }));
vi.mock('@damp/web-shared/api/merchants', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@damp/web-shared/api/merchants')>();
  return { ...actual, merchantsApi: { ...actual.merchantsApi, ...merchants } };
});

const till = { id: 'mer_1', name: 'Acme', currency: 'USD', settlementKind: 'WALLET', status: 'APPROVED' } as Merchant;
const charge = (patch: Partial<Charge> = {}): Charge => ({
  id: 'inv_1',
  number: 'INV-0001',
  amount: { amount: '12.50', currency: 'USD', decimals: 2, display: '$12.50' },
  status: 'OPEN',
  expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
  description: '',
  payLink: 'http://localhost/pay/tok',
  paidAt: null,
  createdAt: '2026-12-01T00:00:00Z',
  ...patch,
});

describe('point of sale', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.clearAllMocks();
    merchants.mine.mockResolvedValue([till]);
  });

  it('shows the charge QR, then flips to paid when polling reports PAID', async () => {
    merchants.createCharge.mockResolvedValue(charge());
    merchants.getCharge.mockResolvedValue(charge({ status: 'PAID' }));
    renderSignedIn(<PosPage />, ['company']);

    await userEvent.type(await screen.findByLabelText(/amount/i), '12.50');
    await userEvent.click(screen.getByRole('button', { name: 'Create charge' }));
    expect(await screen.findByAltText('QR code to pay $12.50')).toBeInTheDocument();
    expect(merchants.createCharge).toHaveBeenCalledWith('mer_1', { amount: '12.50', description: undefined });

    expect(await screen.findByText('Paid', undefined, { timeout: 4000 })).toBeInTheDocument();
    expect(merchants.getCharge).toHaveBeenCalledWith('mer_1', 'inv_1');
  });

  it('points a company without an approved wallet merchant at the profile form', async () => {
    merchants.mine.mockResolvedValue([{ ...till, status: 'PENDING' }]);
    renderSignedIn(<PosPage />, ['company']);
    expect(await screen.findByRole('link', { name: /merchant profile/i })).toHaveAttribute('href', '/bills');
  });
});

describe('scan to pay', () => {
  function Where() {
    const l = useLocation();
    return <p>at {l.pathname}{l.search}</p>;
  }
  const renderScan = () =>
    renderSignedIn(
      <Routes>
        <Route path="/scan" element={<ScanPage />} />
        <Route path="*" element={<Where />} />
      </Routes>,
      ['customer'],
      '/scan',
    );

  it('opens a pasted pay link', async () => {
    renderScan();
    await userEvent.type(screen.getByLabelText('Payment link'), `${window.location.origin}/pay/tok_1`);
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('at /pay/tok_1')).toBeInTheDocument();
  });

  it('refuses a foreign link', async () => {
    renderScan();
    await userEvent.type(screen.getByLabelText('Payment link'), 'https://evil.test/pay/tok_1');
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(screen.getByText('Not a DAMP payment code.')).toBeInTheDocument());
  });
});
