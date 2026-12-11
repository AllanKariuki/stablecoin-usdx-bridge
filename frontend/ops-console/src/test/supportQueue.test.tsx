import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { supportApi, type Ticket } from '@damp/web-shared/api/support';
import { AuthProvider } from '@damp/web-shared/auth';
import SupportQueue from '../pages/support/SupportQueue';
import SupportTicket from '../pages/support/SupportTicket';

const b64url = (value: object) => btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const ticket: Ticket = {
  id: 'tkt_1',
  partyId: 'party-1',
  subject: 'Missing deposit',
  category: 'PAYMENT',
  transactionRef: null,
  status: 'OPEN',
  assignee: null,
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
};

const renderAt = (path: string, element: React.ReactNode, route: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <Routes>
          <Route path={route} element={element} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );

beforeEach(() => {
  const token = [b64url({ alg: 'none' }), b64url({ sub: 'staff-1', exp: Math.floor(Date.now() / 1000) + 3600, realm_access: { roles: ['admin'] } }), 'sig'].join('.');
  sessionStorage.setItem('damp.access_token', token);
});

afterEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('support', () => {
  it('lists queue tickets', async () => {
    vi.spyOn(supportApi, 'queue').mockResolvedValue([ticket]);
    renderAt('/support', <SupportQueue />, '/support');
    expect(await screen.findByText('Missing deposit')).toBeInTheDocument();
  });

  it('resolves a ticket', async () => {
    vi.spyOn(supportApi, 'queueTicket').mockResolvedValue({ ticket, messages: [{ id: 'm1', authorPartyId: 'party-1', authorKind: 'CUSTOMER', body: 'Where is it?', createdAt: ticket.createdAt }] });
    const resolve = vi.spyOn(supportApi, 'resolve').mockResolvedValue({ ticket: { ...ticket, status: 'RESOLVED' } });
    renderAt('/support/tkt_1', <SupportTicket />, '/support/:ticketId');

    expect(await screen.findByText('Where is it?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /resolve/i }));
    await waitFor(() => expect(resolve).toHaveBeenCalledWith('tkt_1'));
  });
});
