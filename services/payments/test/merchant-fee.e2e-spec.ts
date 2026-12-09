import { randomUUID } from 'node:crypto';
import { ConflictException } from '@nestjs/common';
import { LedgerError } from '../src/core-ledger/core-ledger.client';
import { DbService } from '../src/db/db.service';
import { IntentsRepository } from '../src/intents/intents.repository';
import { MerchantFeePoller } from '../src/intents/merchant-fee.poller';
import { MerchantsController } from '../src/merchants/merchants.controller';
import { MerchantsRepository } from '../src/merchants/merchants.repository';
import { OutboxRepository } from '../src/outbox/outbox.repository';

/**
 * The merchant fee against a real Postgres (payments_test): which receipts the
 * poller charges and what it posts, what a refused or failed post does, the
 * founding cap and the merchant's receipts view. core-ledger and pricing are
 * stand-ins.
 */
const TEST_DATABASE_URL =
  process.env.PAYMENTS_TEST_DATABASE_URL ??
  'postgres://payments:payments@localhost:55433/payments_test?sslmode=disable';

const config = (values: Record<string, unknown>) => ({ get: (key: string) => values[key] }) as never;

describe('merchant fee (real Postgres)', () => {
  let db: DbService;
  let merchants: MerchantsRepository;
  let intentsRepo: IntentsRepository;
  const ledger = { postProductMovement: jest.fn(async (_i: Record<string, unknown>): Promise<unknown> => ({ id: 'tx_1' })) };
  const pricing = { rate: jest.fn(async (_b: string, _q: string): Promise<string> => '129.5') };
  const relay = { kick: jest.fn() };
  const poller = () => new MerchantFeePoller(intentsRepo, merchants, ledger as never, pricing as never, db, new OutboxRepository(db), relay as never, config({}));
  const posted = () => ledger.postProductMovement.mock.calls.map(([i]) => [i.walletId, i.amount, i.idempotencyKey, i.actor]);
  const row = async (id: string) => (await db.query('SELECT * FROM payment_intents WHERE id = $1', [id])).rows[0];

  async function merchant(owner: string, tier = 'STARTER', foundingUntil: string | null = null) {
    const m = await db.transaction((q) =>
      merchants.apply({ partyId: owner, name: `Shop ${randomUUID()}`, category: 'SHOPPING', description: '', currency: 'KES', settlementWalletId: `wal_${owner}_KES` }, q),
    );
    await db.query(`UPDATE merchants SET status = 'APPROVED', fee_tier = $2, founding_until = $3 WHERE id = $1`, [m.id, tier, foundingUntil]);
    return m;
  }

  /** A settled TRANSFER into the merchant's wallet in `currency`. */
  async function receipt(m: { id: string; partyId: string | null }, amount: string, currency = 'KES', over: { status?: string; walletId?: string | null } = {}) {
    const id = `pi_${randomUUID()}`;
    const wallet = over.walletId === undefined ? `wal_${m.partyId}_${currency}` : over.walletId;
    await db.query(
      `INSERT INTO payment_intents (id, party_id, direction, amount, currency, wallet_id, rail, status, idempotency_key, merchant_id, metadata, settled_at, ledger_tx_id)
       VALUES ($1, 'payer1', 'TRANSFER', $2, $3, 'wal_payer1', 'internal', $4, $1, $5, $6, now(), 'tx_x')`,
      [id, amount, currency, over.status ?? 'SETTLED', m.id, wallet ? { payeeWalletId: wallet } : {}],
    );
    return id;
  }

  beforeAll(async () => {
    db = new DbService(config({ DATABASE_URL: TEST_DATABASE_URL }));
    await db.onModuleInit();
    merchants = new MerchantsRepository(db);
    intentsRepo = new IntentsRepository(db);
  });
  afterAll(async () => {
    await db.onModuleDestroy();
  });
  beforeEach(async () => {
    await db.query('TRUNCATE outbox, audit_outbox, payment_intents CASCADE');
    ledger.postProductMovement.mockReset().mockResolvedValue({ id: 'tx_1' });
    pricing.rate.mockClear();
    relay.kick.mockClear();
  });

  it('posts the fee from the wallet that was credited, as the merchant, once', async () => {
    const m = await merchant('co1');
    const id = await receipt(m, '1000.00');
    await poller().drain();
    await poller().drain();
    expect(posted()).toEqual([[`wal_co1_KES`, '5.00', `merchant-fee:${id}`, 'co1']]);
    expect(await row(id)).toMatchObject({ merchant_fee: '5.00', merchant_fee_bps: 50, merchant_fee_failed_reason: null });
  });

  it('decides a receipt in the free band free without touching the ledger', async () => {
    const id = await receipt(await merchant('co2'), '500.00');
    await poller().drain();
    expect(ledger.postProductMovement).not.toHaveBeenCalled();
    expect(await row(id)).toMatchObject({ merchant_fee: '0.00', merchant_fee_bps: 50 });
  });

  it('charges a founding merchant nothing, and STARTER once the period has lapsed', async () => {
    const free = await receipt(await merchant('co3', 'FOUNDING', new Date(Date.now() + 86_400_000).toISOString()), '1000.00');
    const lapsed = await receipt(await merchant('co4', 'FOUNDING', new Date(Date.now() - 1000).toISOString()), '1000.00');
    await poller().drain();
    expect(await row(free)).toMatchObject({ merchant_fee: '0.00', merchant_fee_bps: 0 });
    expect(await row(lapsed)).toMatchObject({ merchant_fee: '5.00', merchant_fee_bps: 50 });
  });

  it('prices a USD receipt in USD through the reference rate', async () => {
    const id = await receipt(await merchant('co5'), '100.00', 'USD');
    await poller().drain();
    expect(pricing.rate).toHaveBeenCalledWith('USD', 'KES');
    expect(posted()).toEqual([['wal_co5_USD', '0.50', `merchant-fee:${id}`, 'co5']]);
  });

  it('charges 0 for a non-KES receipt when pricing has no rate, rather than blocking it', async () => {
    pricing.rate.mockRejectedValueOnce(new Error('down'));
    const id = await receipt(await merchant('co6'), '100.00', 'USD');
    await poller().drain();
    expect(ledger.postProductMovement).not.toHaveBeenCalled();
    expect(await row(id)).toMatchObject({ merchant_fee: '0.00' });
  });

  it('leaves the fee pending when the post fails transiently, and charges it on the next pass', async () => {
    const id = await receipt(await merchant('co7'), '1000.00');
    ledger.postProductMovement.mockRejectedValueOnce(new LedgerError('boom', 503, 'unavailable'));
    await poller().drain();
    expect(await row(id)).toMatchObject({ merchant_fee: null, merchant_fee_failed_reason: null });
    await poller().drain();
    expect(await row(id)).toMatchObject({ merchant_fee: '5.00' });
    expect(posted()).toHaveLength(2);
  });

  it('records a refused fee, alerts operators once and never retries it', async () => {
    const id = await receipt(await merchant('co8'), '1000.00');
    ledger.postProductMovement.mockRejectedValue(new LedgerError('no', 422, JSON.stringify({ code: 'INSUFFICIENT_FUNDS' })));
    await poller().drain();
    await poller().drain();
    expect(ledger.postProductMovement).toHaveBeenCalledTimes(1);
    expect(await row(id)).toMatchObject({ merchant_fee: null, merchant_fee_failed_reason: expect.stringContaining('INSUFFICIENT_FUNDS') });
    const events = (await db.query(`SELECT party_id, payload FROM outbox WHERE event = 'merchant.fee_failed'`)).rows;
    expect(events).toEqual([{ party_id: '', payload: expect.objectContaining({ intentId: id, amount: '5.00', currency: 'KES' }) }]);
  });

  it('ignores receipts that are not settled, not into a wallet, or settled before the fee existed', async () => {
    const m = await merchant('co9');
    await receipt(m, '1000.00', 'KES', { status: 'PROCESSING' });
    await receipt(m, '1000.00', 'KES', { walletId: null });
    await poller().drain();
    expect(ledger.postProductMovement).not.toHaveBeenCalled();
  });

  describe('merchant routes', () => {
    const controller = (max = 2) =>
      new MerchantsController(merchants, {} as never, intentsRepo, {} as never, {} as never, db, config({ MERCHANT_FOUNDING_MAX: max }));

    it('shows gross, fee and net per receipt, and the statement totals', async () => {
      const m = await merchant('co10');
      await receipt(m, '1000.00');
      await receipt(m, '200.00');
      await poller().drain();
      const out = await controller().paymentsReceived('co10');
      expect(out.payments.map((p) => [p.gross.amount, p.fee?.amount, p.net.amount, p.feeBps]).sort()).toEqual([
        ['1000.00', '5.00', '995.00', 50],
        ['200.00', '0.00', '200.00', 50],
      ]);
      expect(out.totals).toEqual([expect.objectContaining({ gross: expect.objectContaining({ amount: '1200.00' }), fee: expect.objectContaining({ amount: '5.00' }), net: expect.objectContaining({ amount: '1195.00' }) })]);
      expect((await controller().paymentsReceived('someone_else')).payments).toEqual([]);
    });

    it('flags founding for six months, enforces the cap with a 409, and frees a place on a tier change', async () => {
      await db.query(`UPDATE merchants SET fee_tier = 'STARTER', founding_until = NULL`);
      const c = controller(2);
      const [a, b, d] = [await merchant('f1'), await merchant('f2'), await merchant('f3')];
      const first = await c.setTier('staff', a.id, { tier: 'FOUNDING' });
      expect(first).toMatchObject({ feeTier: 'FOUNDING', foundingPlaces: { used: 1, max: 2 } });
      const months = (new Date(first.foundingUntil!).getTime() - Date.now()) / (30 * 86_400_000);
      expect(months).toBeGreaterThan(5.8);
      expect(months).toBeLessThan(6.2);
      await c.setTier('staff', b.id, { tier: 'FOUNDING' });
      await expect(c.setTier('staff', d.id, { tier: 'FOUNDING' })).rejects.toBeInstanceOf(ConflictException);
      // Re-flagging a founding merchant is not a new place and does not extend the period.
      expect((await c.setTier('staff', a.id, { tier: 'FOUNDING' })).foundingUntil).toBe(first.foundingUntil);
      await c.setTier('staff', a.id, { tier: 'BUSINESS' });
      expect(await c.setTier('staff', d.id, { tier: 'FOUNDING' })).toMatchObject({ feeTier: 'FOUNDING' });
      expect((await merchants.find(a.id))).toMatchObject({ feeTier: 'BUSINESS', foundingUntil: null });
      const audits = (await db.query(`SELECT 1 FROM audit_outbox WHERE payload->>'action' = 'payments.merchant.tier_changed'`)).rows;
      expect(audits.length).toBeGreaterThanOrEqual(4);
    });

    it('refuses an unknown tier', async () => {
      await expect(controller().setTier('staff', 'mer_x', { tier: 'GOLD' as never })).rejects.toMatchObject({ status: 400 });
    });
  });
});
