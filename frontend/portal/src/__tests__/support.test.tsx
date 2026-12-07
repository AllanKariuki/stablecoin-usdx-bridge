import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import type { Ticket, TicketThread } from '@damp/web-shared/api/support';
import TicketThreadPage from '../pages/help/TicketThreadPage';
import { renderSignedIn } from '../test/auth';

const { support } = vi.hoisted(() => ({ support: { ticket: vi.fn(), reply: vi.fn(), close: vi.fn() } }));
vi.mock('@damp/web-shared/api/support', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@damp/web-shared/api/support')>();
  return { ...actual, supportApi: { ...actual.supportApi, ...support } };
});

const thread = (status: Ticket['status']): TicketThread => ({
  ticket: { id: 'tkt_1', partyId: 'p1', subject: 'Missing deposit', category: 'PAYMENT', transactionRef: null, status, assignee: null, createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-01T10:00:00Z' },
  messages: [
    { id: 'm1', authorPartyId: 'p1', authorKind: 'CUSTOMER', body: 'Where is my money?', createdAt: '2026-12-01T10:00:00Z' },
    { id: 'm2', authorPartyId: 's1', authorKind: 'STAFF', body: 'Checking now.', createdAt: '2026-12-01T10:05:00Z' },
  ],
});

const renderThread = () =>
  renderSignedIn(
    <Routes>
      <Route path="/help/tickets/:ticketId" element={<TicketThreadPage />} />
    </Routes>,
    ['customer'],
    '/help/tickets/tkt_1',
  );

describe('TicketThreadPage', () => {
  beforeEach(() => Object.values(support).forEach((fn) => fn.mockReset()));

  it('renders the thread and posts a reply', async () => {
    support.ticket.mockResolvedValue(thread('PENDING_CUSTOMER'));
    support.reply.mockResolvedValue({});
    const user = userEvent.setup();
    renderThread();

    expect(await screen.findByText('Where is my money?')).toBeInTheDocument();
    expect(screen.getByText('Checking now.')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Reply'), 'Thanks');
    await user.click(screen.getByRole('button', { name: /send reply/i }));
    await waitFor(() => expect(support.reply).toHaveBeenCalledWith('tkt_1', 'Thanks'));
  });

  it('disables the reply box on a closed ticket', async () => {
    support.ticket.mockResolvedValue(thread('CLOSED'));
    renderThread();

    expect(await screen.findByLabelText('Reply')).toBeDisabled();
    expect(screen.getByRole('button', { name: /send reply/i })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /close ticket/i })).not.toBeInTheDocument();
  });
});
