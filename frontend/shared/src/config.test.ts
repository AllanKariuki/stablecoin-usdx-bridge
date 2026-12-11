import { afterEach, describe, expect, it, vi } from 'vitest';
import { featureEnabled, registrationOpen } from './config';
import { walletsApi } from './api/wallets';

vi.mock('./api/client', () => ({
  get: vi.fn().mockResolvedValue([
    { code: 'USD', kind: 'FIAT' },
    { code: 'BTC', kind: 'CRYPTO' },
    { code: 'SOL', kind: 'CRYPTO' },
    { code: 'USDT', kind: 'CRYPTO' },
    { code: 'USDX', kind: 'CRYPTO' },
  ]),
  post: vi.fn(),
  patch: vi.fn(),
}));

const disable = (list: string) => {
  window.RUNTIME_CONFIG = { VITE_DISABLED_FEATURES: list };
};

describe('featureEnabled', () => {
  afterEach(() => {
    window.RUNTIME_CONFIG = undefined;
  });

  it('is on for everything by default', () => {
    expect(featureEnabled('loans')).toBe(true);
    expect(featureEnabled('crypto')).toBe(true);
  });

  it('is off only for the listed keys, ignoring spaces', () => {
    disable('loans, crypto');
    expect(featureEnabled('loans')).toBe(false);
    expect(featureEnabled('crypto')).toBe(false);
    expect(featureEnabled('trading')).toBe(true);
  });

  it('drops BTC/ETH/SOL/USDT from the currency list when crypto is off, but keeps USD-X', async () => {
    expect((await walletsApi.currencies()).map((c) => c.code)).toEqual(['USD', 'BTC', 'SOL', 'USDT', 'USDX']);
    disable('crypto');
    expect((await walletsApi.currencies()).map((c) => c.code)).toEqual(['USD', 'USDX']);
  });
});

describe('registrationOpen', () => {
  afterEach(() => {
    window.RUNTIME_CONFIG = undefined;
  });

  it('is open by default and closes only on "false"', () => {
    expect(registrationOpen()).toBe(true);
    window.RUNTIME_CONFIG = { VITE_REGISTRATION_OPEN: 'false' };
    expect(registrationOpen()).toBe(false);
    window.RUNTIME_CONFIG = { VITE_REGISTRATION_OPEN: 'true' };
    expect(registrationOpen()).toBe(true);
  });
});
