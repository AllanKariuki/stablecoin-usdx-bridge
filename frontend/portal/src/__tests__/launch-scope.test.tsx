import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import type { Wallet } from '@damp/web-shared/api';
import { AppShell } from '@damp/web-shared/layout';
import App from '../App';
import AddWalletWizard from '../components/AddWalletWizard';
import WalletsPage from '../pages/WalletsPage';
import { portalNav } from '../nav';
import { currencyMeta } from '../lib/currency';
import { renderSignedIn } from '../test/auth';

const { ledger, rates, walletsApi } = vi.hoisted(() => ({
  ledger: { wallets: vi.fn() },
  rates: { rates: vi.fn() },
  walletsApi: { currencies: vi.fn() },
}));
vi.mock('@damp/web-shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@damp/web-shared/api')>();
  return {
    ...actual,
    ledgerApi: { ...actual.ledgerApi, ...ledger },
    ratesApi: { ...actual.ratesApi, ...rates },
    walletsApi: { ...actual.walletsApi, ...walletsApi },
  };
});

const disable = (list: string) => {
  window.RUNTIME_CONFIG = { VITE_DISABLED_FEATURES: list };
};

const btcWallet: Wallet = {
  id: 'w-btc',
  accountId: 'acct-w-btc',
  userId: 'u1',
  currency: 'BTC',
  chain: '',
  address: '',
  status: 'ACTIVE',
  label: '',
  isDefault: true,
  balance: { amount: '0.50000000', currency: 'BTC', decimals: 8, display: '0.50000000' },
};

describe('launch scope', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    ledger.wallets.mockReset().mockResolvedValue([btcWallet]);
    rates.rates.mockReset().mockResolvedValue({ base: 'USD', entries: [] });
    walletsApi.currencies.mockReset().mockResolvedValue([]);
  });
  afterEach(() => {
    window.RUNTIME_CONFIG = undefined;
  });

  it('hides nav items of disabled modules and any group left empty', async () => {
    disable('loans,planning,usdx');
    renderSignedIn(<AppShell appName="Self-Service" nav={portalNav()}><p>body</p></AppShell>, ['customer'], '/home');
    const nav = (await screen.findAllByRole('navigation', { name: 'Main' }))[0];
    expect(nav).not.toHaveTextContent(/Loans|Planning|USD-X/);
    expect(nav).toHaveTextContent('Wallets');
  });

  it('renders not-found for the routes of a disabled module', async () => {
    disable('loans');
    renderSignedIn(<App />, ['customer'], '/loans');
    expect(await screen.findByText("We couldn't find that page")).toBeInTheDocument();
  });

  it('shows US Dollar instead of USD-X unless the module is on', () => {
    expect(currencyMeta('USDX').name).toBe('USD-X');
    disable('usdx');
    expect(currencyMeta('USDX').name).toBe('US Dollar');
  });

  it('does not offer the Crypto wallet type when crypto is off', async () => {
    disable('crypto');
    renderSignedIn(<AddWalletWizard open onClose={() => undefined} wallets={[]} />);
    expect(await screen.findByRole('radio', { name: /Fiat/ })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /Crypto/ })).not.toBeInTheDocument();
  });

  it('still shows the balance of a crypto wallet the user already holds', async () => {
    disable('crypto');
    renderSignedIn(<WalletsPage />, ['customer'], '/wallets');
    expect(await screen.findByText('0.50000000')).toBeInTheDocument();
  });
});
