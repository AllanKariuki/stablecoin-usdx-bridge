import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@damp/web-shared/auth';
import { reportsApi, type ReportRun } from '@damp/web-shared/api/reports';
import Reports from '../pages/auditor/Reports';

const b64url = (v: object) => btoa(JSON.stringify(v)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

beforeEach(() => {
  const token = [b64url({ alg: 'none' }), b64url({ sub: 'a-1', exp: Math.floor(Date.now() / 1000) + 3600, realm_access: { roles: ['admin'] } }), 'sig'].join('.');
  sessionStorage.setItem('damp.access_token', token);
});

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
});

describe('reports page', () => {
  it('asks for a wallet id, runs the statement with it and opens the run page', async () => {
    vi.spyOn(reportsApi, 'definitions').mockResolvedValue([
      { id: 'def_ws', name: 'Wallet statement', kind: 'WALLET_STATEMENT', description: 'd', params: {}, requiredPermission: 'reports:read' },
    ]);
    vi.spyOn(reportsApi, 'runs').mockResolvedValue([]);
    const start = vi.spyOn(reportsApi, 'start').mockResolvedValue({ id: 'run_9' } as ReportRun);
    render(
      <MemoryRouter initialEntries={['/reports']}>
        <AuthProvider>
          <Routes>
            <Route path="/reports" element={<Reports />} />
            <Route path="/reports/runs/:runId" element={<p>run page</p>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await userEvent.click(await screen.findByRole('button', { name: /run report/i }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /run report/i }));
    expect(await screen.findByText('Enter a wallet id.')).toBeInTheDocument();
    expect(start).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText(/wallet id/i), 'w_1');
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /run report/i }));
    await waitFor(() => expect(start).toHaveBeenCalledWith('def_ws', { walletId: 'w_1' }));
    expect(await screen.findByText('run page')).toBeInTheDocument();
  });
});
