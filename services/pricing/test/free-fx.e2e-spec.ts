import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { CoreLedgerClient } from '../src/core-ledger/core-ledger.client';
import { DbService } from '../src/db/db.service';
import { DbExposureGuard } from '../src/exposure/db-exposure.guard';
import { parseRate } from '../src/money/rate';
import { PairsRepository } from '../src/pairs/pairs.repository';
import { FreeFxPromo } from '../src/quotes/free-fx.promo';
import { QuotesService } from '../src/quotes/quotes.service';
import { Aggregator } from '../src/rates/aggregator';

/**
 * Launch pricing against the real `pricing_test` database: the 100 bps
 * spread the migration seeds, and the "first USD 100 converted at 0%"
 * promotion, whose cap and window are database properties.
 *
 *   PRICING_TEST_DATABASE_URL=postgres://pricing:pricing@localhost:55433/pricing_test?sslmode=disable \
 *     pnpm --filter @damp/pricing test
 */
const TEST_DATABASE_URL =
  process.env.PRICING_TEST_DATABASE_URL ?? 'postgres://pricing:pricing@localhost:55433/pricing_test?sslmode=disable';

const FUTURE = new Date(Date.now() + 86_400_000).toISOString();
const PAST = new Date(Date.now() - 86_400_000).toISOString();

describe('pricing launch pricing (real Postgres)', () => {
  let db: DbService;

  beforeAll(async () => {
    db = new DbService({ get: () => TEST_DATABASE_URL } as unknown as ConfigService);
    await db.onModuleInit();
  });

  afterAll(async () => {
    await db.onModuleDestroy();
  });

  const aggregator = {
    rateFor: jest.fn(() => ({ rate: parseRate('129.50'), sources: ['stub'], at: new Date() })),
  } as unknown as Aggregator;

  const ledger = {
    createQuote: jest.fn(async (input: Record<string, unknown>) => ({
      id: randomUUID(),
      spread_bps: input.spreadBps,
      expires_at: new Date(Date.now() + 300_000).toISOString(),
    })),
  } as unknown as CoreLedgerClient;

  function service(env: Record<string, string>): QuotesService {
    const config = { get: (k: string) => env[k] } as unknown as ConfigService;
    const guard = new DbExposureGuard(db, { get: () => '100000' } as unknown as ConfigService);
    return new QuotesService(ledger, aggregator, new PairsRepository(db), guard, new FreeFxPromo(db, config), config);
  }
  const promoOn = { PROMO_FREE_FX_UNTIL: FUTURE, PROMO_FREE_FX_USD: '100', PROMO_FREE_FX_DAYS: '60' };
  const party = () => `promo_${randomUUID()}`;

  it('seeds 100 bps on every pair a customer converts, fiat to fiat', async () => {
    const { rows } = await db.query<{ n: string; bad: string }>(
      `SELECT count(*) AS n, count(*) FILTER (WHERE spread_bps <> 100) AS bad
         FROM pricing_pairs
        WHERE base_ccy IN ('USD','EUR','GBP','KES') AND quote_ccy IN ('USD','EUR','GBP','KES')`,
    );
    expect(Number(rows[0].n)).toBe(12);
    expect(Number(rows[0].bad)).toBe(0);
  });

  it('charges the full 100 bps with the promotion off', async () => {
    const quote = await service({}).create({ from: 'USD', to: 'KES', amount: '50', partyId: party() });
    expect(quote).toMatchObject({ spread_bps: 100, promo: null });
  });

  it.each([
    ['unset', ''],
    ['passed', PAST],
  ])('is off when the date is %s', async (_name, until) => {
    const quote = await service({ ...promoOn, PROMO_FREE_FX_UNTIL: until }).create({ from: 'USD', to: 'KES', amount: '50', partyId: party() });
    expect(quote).toMatchObject({ spread_bps: 100, promo: null });
  });

  it('quotes at 0%, stamps the quote row, and stops once the USD 100 is used', async () => {
    const svc = service(promoOn);
    const partyId = party();

    const first = await svc.create({ from: 'USD', to: 'KES', amount: '60', partyId });
    expect(first).toMatchObject({ spread_bps: 0, promo: 'FREE_FX', fee: '0.00', gross: '7770.00', net: '7770.00' });
    expect(ledger.createQuote).toHaveBeenLastCalledWith(expect.objectContaining({ spreadBps: 0 }));
    const { rows } = await db.query<{ promo: string; spread_bps: number }>('SELECT promo, spread_bps FROM quotes_issued WHERE quote_id = $1', [first.quote_id]);
    expect(rows[0]).toEqual({ promo: 'FREE_FX', spread_bps: 0 });

    // 60 + 60 would pass the cap: the second pays the full spread.
    expect(await svc.create({ from: 'USD', to: 'KES', amount: '60', partyId })).toMatchObject({ spread_bps: 100, promo: null });
    // ...but what is left of the allowance is still free.
    expect(await svc.create({ from: 'USD', to: 'KES', amount: '40', partyId })).toMatchObject({ spread_bps: 0, promo: 'FREE_FX' });
    expect(await svc.create({ from: 'USD', to: 'KES', amount: '1', partyId })).toMatchObject({ spread_bps: 100, promo: null });
  });

  it('holds the cap under concurrent quote requests', async () => {
    const svc = service(promoOn);
    const partyId = party();
    const quotes = await Promise.all(Array.from({ length: 2 }, () => svc.create({ from: 'USD', to: 'KES', amount: '60', partyId })));
    expect(quotes.filter((q) => q.promo === 'FREE_FX')).toHaveLength(1);
    expect(quotes.filter((q) => q.spread_bps === 100)).toHaveLength(1);

    // Eight racing 30s fit three times into 100.
    const other = party();
    const racing = await Promise.all(Array.from({ length: 8 }, () => svc.create({ from: 'USD', to: 'KES', amount: '30', partyId: other })));
    expect(racing.filter((q) => q.promo === 'FREE_FX')).toHaveLength(3);
  });

  it('prices a TO-side quote at 0% with the smaller pinned amount', async () => {
    const solved = await service(promoOn).create({ from: 'USD', to: 'KES', amount: '1295.00', amountSide: 'TO', partyId: party() });
    expect(solved).toMatchObject({ spread_bps: 0, promo: 'FREE_FX', amount: '10.00', net: '1295.00' });
  });

  it('ends the window PROMO_FREE_FX_DAYS after the first quote', async () => {
    const svc = service(promoOn);
    const partyId = party();
    await svc.create({ from: 'USD', to: 'KES', amount: '10', partyId });
    await db.query(`UPDATE fx_promo_allowance SET first_quote_at = now() - interval '61 days' WHERE party_id = $1`, [partyId]);
    expect(await svc.create({ from: 'USD', to: 'KES', amount: '10', partyId })).toMatchObject({ spread_bps: 100, promo: null });
  });
});
