import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { waitlistApi, type WaitlistEntry } from '@damp/web-shared/api/launch';
import Waitlist from '../pages/admin/Waitlist';

const entry = (patch: Partial<WaitlistEntry>): WaitlistEntry => ({
  name: 'Wanjiru',
  phone: '254712345678',
  email: null,
  holdsDollars: 'YES_USDT',
  source: 'tiktok',
  createdAt: '2026-12-01T10:00:00Z',
  ...patch,
});

afterEach(() => vi.restoreAllMocks());

describe('waitlist page', () => {
  it('counts by holds-dollars and source, and downloads the CSV', async () => {
    vi.spyOn(waitlistApi, 'list').mockResolvedValue([entry({}), entry({ name: 'Otieno', phone: '254711111111', holdsDollars: 'NO', source: null })]);
    const download = vi.spyOn(waitlistApi, 'downloadCsv').mockResolvedValue();
    render(
      <MemoryRouter>
        <Waitlist />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Otieno')).toBeInTheDocument();
    const summary = screen.getByRole('list', { name: 'Summary' });
    expect(summary).toHaveTextContent('2On the list');
    expect(summary).toHaveTextContent('1From tiktok');
    expect(summary).toHaveTextContent('1From direct');

    await userEvent.click(screen.getByRole('button', { name: /download csv/i }));
    await waitFor(() => expect(download).toHaveBeenCalled());
  });
});
