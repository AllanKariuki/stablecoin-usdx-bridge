import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Charge, Merchant, MerchantReceipt, Receipt } from '@damp/web-shared/api/merchants';
import PosPage from '../pages/PosPage';
import MerchantProfileTab from '../pages/bills/MerchantProfileTab';
import { renderSignedIn } from '../test/auth';

const { merchants } = vi.hoisted(() => ({ merchants: { mine: vi.fn(), listCharges: vi.fn(), received: vi.fn() } }));
vi.mock('qrcode', () => ({ default: { toString: vi.fn(async () => '<svg xmlns="http://www.w3.org/2000/svg"/>') } }));
vi.mock('@damp/web-shared/api/merchants', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@damp/web-shared/api/merchants')>();
  return { ...actual, merchantsApi: { ...actual.merchantsApi, ...merchants } };
});

const kes = (amount: string) => ({ amount, currency: 'KES', decimals: 2, display: `KSh ${amount}` });
const receipt: Receipt = { gross: kes('1,000.00'), fee: kes('5.00'), feeBps: 50, feeFailed: false, net: kes('995.00') };
const till = { id: 'mer_1', name: 'Acme', currency: 'KES', settlementKind: 'WALLET', status: 'APPROVED', acceptedCurrencies: [{ currency: 'KES', settlementWalletId: 'wal_1' }] } as Merchant;

describe('merchant fee in the portal', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.clearAllMocks();
    merchants.mine.mockResolvedValue([till]);
  });

  it('shows the fee and what the merchant keeps on a paid charge', async () => {
    const paid = { id: 'inv_1', number: 'INV-0001', amount: kes('1,000.00'), status: 'PAID', description: '', createdAt: '2026-12-01T00:00:00Z', receipt } as Charge;
    merchants.listCharges.mockResolvedValue([paid]);
    renderSignedIn(<PosPage />, ['company']);

    await userEvent.click(await screen.findByRole('tab', { name: 'Recent charges' }));
    expect(await screen.findByText('Fee: KSh 5.00 (0.5%)')).toBeInTheDocument();
    expect(screen.getByText('You keep: KSh 995.00')).toBeInTheDocument();
  });

  it('shows the plan with its founding expiry, and the receipts with fee and net', async () => {
    merchants.mine.mockResolvedValue([{ ...till, feeTier: 'FOUNDING', foundingUntil: '2027-06-09T00:00:00Z' }]);
    const row: MerchantReceipt = { ...receipt, id: 'pi_1', merchantId: 'mer_1', merchantName: 'Acme', description: '', billReference: null, settledAt: '2026-12-09T10:00:00Z' };
    merchants.received.mockResolvedValue({ payments: [row], totals: [{ gross: row.gross, fee: row.fee, net: row.net }] });
    renderSignedIn(<MerchantProfileTab wallets={[]} />, ['company']);

    expect(await screen.findByText('Founding')).toBeInTheDocument();
    expect(screen.getByText(/no fees until/)).toBeInTheDocument();
    expect(await screen.findByText('Fee: KSh 5.00 (0.5%)')).toBeInTheDocument();
    expect(screen.getByText('You keep: KSh 995.00')).toBeInTheDocument();
    expect(screen.getByText(/KES total: KSh 1,000.00 received, KSh 5.00 in fees, you keep KSh 995.00/)).toBeInTheDocument();
  });
});
