import { NotFoundException } from '@nestjs/common';
import { MerchantsController } from '../src/merchants/merchants.controller';
import { convertRoundUp } from '../src/money/money';
import { PricingClient } from '../src/pricing/pricing.client';

describe('convertRoundUp', () => {
  it('rounds up at the target decimals, never down', () => {
    expect(convertRoundUp('1000.00', 'KES', '0.007712', 'USD')).toBe('7.72');
    expect(convertRoundUp('1000.00', 'KES', '0.0077', 'USD')).toBe('7.70'); // exact stays exact
    expect(convertRoundUp('1.00', 'USD', '0.00001234', 'BTC')).toBe('0.00001234');
    expect(convertRoundUp('0.01', 'USD', '0.000000001', 'BTC')).toBe('0.00000001'); // dust still rounds up
  });
});

describe('PricingClient', () => {
  const client = (url = 'http://pricing') =>
    new PricingClient({ get: () => url } as never, { accessToken: jest.fn(async () => 'tok') } as never);
  const board = (entry: Record<string, unknown>) =>
    jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ base: 'KES', entries: [entry] }) } as Response);
  afterEach(() => jest.restoreAllMocks());

  it('returns the board rate for an OK pair, authenticated as the service', async () => {
    const f = board({ currency: 'USD', rate: '0.0077', status: 'OK' });
    expect(await client().rate('KES', 'USD')).toBe('0.0077');
    expect(f).toHaveBeenCalledWith('http://pricing/rates?base=KES', { headers: { Authorization: 'Bearer tok' } });
  });

  it.each(['STALE', 'TRIPPED'])('refuses a %s pair with 422 instead of guessing a rate', async (status) => {
    board({ currency: 'USD', rate: null, status });
    await expect(client().rate('KES', 'USD')).rejects.toMatchObject({ status: 422 });
  });

  it('is 503 when pricing is unconfigured or unreachable', async () => {
    await expect(client('').rate('KES', 'USD')).rejects.toMatchObject({ status: 503 });
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('down'));
    await expect(client().rate('KES', 'USD')).rejects.toMatchObject({ status: 503 });
  });
});

describe('accepting another currency', () => {
  const merchant = { id: 'mer_1', partyId: 'party_co', settlementKind: 'WALLET', acceptedCurrencies: [], createdAt: new Date() };
  const setup = (wallet: unknown, found: unknown = merchant) => {
    const repo = { find: jest.fn(async () => found), setAccepted: jest.fn(async () => undefined) };
    const ledger = { getWallet: jest.fn(async () => wallet) };
    const db = { transaction: jest.fn(async (fn: (q: unknown) => Promise<unknown>) => fn({ query: jest.fn(async () => ({ rows: [] })) })) };
    const c = new MerchantsController(repo as never, {} as never, {} as never, {} as never, ledger as never, db as never, { get: () => undefined } as never);
    return { c, repo };
  };

  it('takes the currency from a wallet the company owns and settles into it', async () => {
    const { c, repo } = setup({ id: 'wal_kes', user_id: 'party_co', currency: 'kes' });
    await c.acceptCurrency('party_co', 'mer_1', { settlementWalletId: 'wal_kes' });
    expect(repo.setAccepted).toHaveBeenCalledWith('mer_1', 'KES', 'wal_kes', expect.anything());
  });

  it('is 404 for a wallet that is not the company\'s, or a merchant that is not theirs', async () => {
    await expect(setup({ id: 'wal_kes', user_id: 'someone', currency: 'KES' }).c.acceptCurrency('party_co', 'mer_1', { settlementWalletId: 'wal_kes' })).rejects.toBeInstanceOf(NotFoundException);
    await expect(setup(null, { ...merchant, partyId: 'other' }).c.acceptCurrency('party_co', 'mer_1', { settlementWalletId: 'wal_kes' })).rejects.toBeInstanceOf(NotFoundException);
  });
});
