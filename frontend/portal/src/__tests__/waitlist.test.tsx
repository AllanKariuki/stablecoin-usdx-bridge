import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '@damp/web-shared/auth';
import type { PublicReserves } from '@damp/web-shared/api/launch';
import Landing from '../pages/Landing';
import ReservesPage from '../pages/ReservesPage';

const { joinWaitlist, fetchPublicReserves } = vi.hoisted(() => ({ joinWaitlist: vi.fn(), fetchPublicReserves: vi.fn() }));
const fetchWithdrawalStats = vi.fn().mockRejectedValue(new Error('not under test'));
vi.mock('@damp/web-shared/api/launch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@damp/web-shared/api/launch')>();
  return { ...actual, joinWaitlist, fetchPublicReserves, fetchWithdrawalStats: (...a: unknown[]) => fetchWithdrawalStats(...a) };
});

const renderAt = (ui: React.ReactElement) =>
  render(
    <MemoryRouter>
      <AuthProvider>{ui}</AuthProvider>
    </MemoryRouter>,
  );

const submit = () => document.querySelector('form button[type=submit]')!;

describe('waitlist (registration closed)', () => {
  beforeEach(() => {
    window.RUNTIME_CONFIG = { VITE_REGISTRATION_OPEN: 'false' };
    joinWaitlist.mockReset().mockResolvedValue(undefined);
  });
  afterEach(() => {
    window.RUNTIME_CONFIG = undefined;
  });

  it('swaps the sign-up CTAs for the waitlist and states the licence status', () => {
    renderAt(<Landing />);
    expect(screen.queryByRole('button', { name: /open an account|open a free account|get started/i })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Join the waitlist' }).length).toBeGreaterThan(0);
    expect(screen.getByText('Opening after our Central Bank of Kenya licence.')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'See the dollars' })[0]).toHaveAttribute('href', '/reserves');
  });

  it('validates, submits and shows the success state', async () => {
    const user = userEvent.setup();
    renderAt(<Landing />);
    await user.click(screen.getAllByRole('button', { name: 'Join the waitlist' })[0]);

    await user.click(submit());
    expect(await screen.findByText('Enter your name (up to 80 characters).')).toBeInTheDocument();
    expect(screen.getByText('Give a phone number or an email so we can reach you.')).toBeInTheDocument();
    expect(screen.getByText('We need your OK to message you.')).toBeInTheDocument();
    expect(joinWaitlist).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Your name'), 'Wanjiru');
    await user.type(screen.getByLabelText(/Phone/), '0712 345 678');
    await user.selectOptions(screen.getByLabelText('Do you already hold or buy dollars?'), 'YES_USDT');
    await user.click(screen.getByLabelText('Message me when DAMP opens'));
    await user.click(submit());

    await waitFor(() =>
      expect(joinWaitlist).toHaveBeenCalledWith(expect.objectContaining({ name: 'Wanjiru', phone: '0712 345 678', holdsDollars: 'YES_USDT', consent: true, website: '' })),
    );
    expect(await screen.findByText(/You’re on the list\. We’ll message you when we open — only after our licence is granted\./)).toBeInTheDocument();
  });

  it('hides the honeypot from people and assistive tech', async () => {
    const user = userEvent.setup();
    renderAt(<Landing />);
    await user.click(screen.getAllByRole('button', { name: 'Join the waitlist' })[0]);
    const trap = document.querySelector('input[name=website]')!;
    expect(trap).toHaveAttribute('tabindex', '-1');
    expect(trap.closest('[aria-hidden=true]')).not.toBeNull();
  });
});

describe('/reserves', () => {
  it('shows the published reserve per currency', async () => {
    const ok: PublicReserves = {
      status: 'OK',
      asOf: '2026-12-08T00:00:00Z',
      currencies: [{ currency: 'USD', reserve: { amount: '1000.00', currency: 'USD', decimals: 2, display: '$1,000.00' }, asOf: '2026-12-01T00:00:00Z', reconciliation: 'OK', healthy: true }],
    };
    fetchPublicReserves.mockResolvedValue(ok);
    renderAt(<ReservesPage />);
    expect(await screen.findByText('$1,000.00')).toBeInTheDocument();
    expect(screen.getByText('Reconciled')).toBeInTheDocument();
  });

  it('shows only the message while under review', async () => {
    fetchPublicReserves.mockResolvedValue({ status: 'UNDER_REVIEW', asOf: '2026-12-08T00:00:00Z', message: 'We are checking our reserves.' });
    renderAt(<ReservesPage />);
    expect(await screen.findByText('We are checking our reserves.')).toBeInTheDocument();
    expect(screen.queryByText(/held in reserve/)).not.toBeInTheDocument();
  });
});
