import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import type { Currency, Wallet } from '@damp/web-shared/api';
import AddWalletWizard from '../components/AddWalletWizard';
import SettingsPage from '../pages/SettingsPage';
import { setShowCryptoCache } from '../hooks/useShowCrypto';
import { renderSignedIn } from '../test/auth';

const { account, walletsApi } = vi.hoisted(() => ({
  account: { preferences: vi.fn(), setPreferences: vi.fn(), security: vi.fn() },
  walletsApi: { currencies: vi.fn() },
}));
vi.mock('@damp/web-shared/api/account', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@damp/web-shared/api/account')>();
  return { ...actual, accountApi: { ...actual.accountApi, ...account } };
});
vi.mock('@damp/web-shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@damp/web-shared/api')>();
  return { ...actual, walletsApi: { ...actual.walletsApi, ...walletsApi } };
});

const currencies: Currency[] = [
  { code: 'USD', kind: 'FIAT', decimals: 2, name: 'US Dollar', nativeChain: '' },
  { code: 'KES', kind: 'FIAT', decimals: 2, name: 'Kenyan Shilling', nativeChain: '' },
  { code: 'BTC', kind: 'CRYPTO', decimals: 8, name: 'Bitcoin', nativeChain: 'BITCOIN' },
  { code: 'USDT', kind: 'CRYPTO', decimals: 6, name: 'Tether USD', nativeChain: 'ETHEREUM' },
];

const wallet = (currency: string): Wallet => ({
  id: `w-${currency}`,
  accountId: `acct-w-${currency}`,
  userId: 'u1',
  currency,
  chain: '',
  address: '',
  status: 'ACTIVE',
  label: '',
  isDefault: true,
  balance: { amount: '1', currency, decimals: 2, display: '1' },
});

const prefs = (showCrypto: boolean) => ({ displayCurrency: 'USD', locale: 'en-KE', showCrypto });

describe('show crypto', () => {
  beforeEach(() => {
    Object.values(account).forEach((fn) => fn.mockReset());
    walletsApi.currencies.mockReset().mockResolvedValue(currencies);
    account.preferences.mockResolvedValue(prefs(false));
    setShowCryptoCache();
  });

  it('a new user gets no crypto type in the add-wallet picker', async () => {
    renderSignedIn(<AddWalletWizard open onClose={() => undefined} wallets={[wallet('USD')]} />);

    expect(await screen.findByRole('radio', { name: /Fiat/ })).toBeInTheDocument();
    await waitFor(() => expect(account.preferences).toHaveBeenCalled());
    expect(screen.queryByRole('radio', { name: /Crypto/ })).not.toBeInTheDocument();
  });

  it('shows crypto once the preference is on', async () => {
    account.preferences.mockResolvedValue(prefs(true));
    renderSignedIn(<AddWalletWizard open onClose={() => undefined} wallets={[wallet('USD')]} />);

    await userEvent.click(await screen.findByRole('radio', { name: /Crypto/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('radio', { name: /Tether USD/ })).toBeInTheDocument();
  });

  it('shows crypto to a user holding USDT without the preference', async () => {
    renderSignedIn(<AddWalletWizard open onClose={() => undefined} wallets={[wallet('USD'), wallet('USDT')]} />);

    await userEvent.click(await screen.findByRole('radio', { name: /Crypto/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('radio', { name: /Bitcoin/ })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /Tether USD/ })).not.toBeInTheDocument();
  });

  it('the settings toggle saves showCrypto with PUT /me/preferences', async () => {
    account.setPreferences.mockResolvedValue(prefs(true));
    renderSignedIn(
      <Routes>
        <Route path="/settings/*" element={<SettingsPage />} />
      </Routes>,
      ['customer'],
      '/settings',
    );

    await userEvent.click(await screen.findByRole('checkbox', { name: /Show crypto \(BTC, ETH, SOL, USDT\)/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Save preferences' }));

    await waitFor(() => expect(account.setPreferences).toHaveBeenCalledWith({ displayCurrency: 'USD', locale: 'en-KE', showCrypto: true }));
  });
});
