import { Pool } from 'pg';
import { DbService } from '../src/db/db.service';
import { IntentsRepository } from '../src/intents/intents.repository';
import { PromisePoller } from '../src/intents/promise.poller';
import { PromiseRepository } from '../src/intents/promise.repository';
import { WithdrawalStatsController } from '../src/intents/withdrawal-stats.controller';
import { render } from '../src/intents/intents.controller';
import { LedgerError } from '../src/core-ledger/core-ledger.client';
import { OutboxRepository } from '../src/outbox/outbox.repository';

/**
 * The withdrawal promise against a real Postgres (same test database as the
 * other e2e specs); the core-ledger client is a mock.
 */
const TEST_DATABASE_URL =
  process.env.PAYMENTS_TEST_DATABASE_URL ??
  'postgres://payments:payments@localhost:55433/payments_test?sslmode=disable';

const config = (values: Record<string, unknown>) => ({ get: (key: string) => values[key] }) as never;

describe('withdrawal promise (real Postgres)', () => {
  let db: DbService;
  let raw: Pool;
  let n = 0;

  const ledger = {
    ensureWallet: jest.fn(async (partyId: string, currency: string) => ({ id: `wal_${partyId}_${currency}`, user_id: partyId, currency, chain: '', status: 'ACTIVE' })),
    postProductMovement: jest.fn(async (input: { product: string; amount: string; idempotencyKey: string }) => ({ id: `tx_${++n}`, type: input.product, status: 'POSTED', created_at: '' })),
  };
  const relay = { kick: jest.fn() };
  const poller = () =>
    new PromisePoller(new IntentsRepository(db), new PromiseRepository(db), ledger as never, db, new OutboxRepository(db), relay as never, config({ PROMISE_MINUTES: 30, PROMISE_CREDIT_KES: '100' }));
  const movements = () => ledger.postProductMovement.mock.calls.map(([i]) => [i.product, i.amount, i.idempotencyKey]);
  const events = async (event: string) => (await raw.query(`SELECT party_id, payload FROM outbox WHERE event = $1`, [event])).rows;
  const promiseRow = async (id: string) => (await raw.query('SELECT * FROM withdrawal_promises WHERE intent_id = $1', [id])).rows[0];

  /** A KES withdrawal on the M-Pesa rail created `ageMin` minutes ago. */
  async function withdrawal(id: string, ageMin: number, over: { party?: string; status?: string; settledAfterMin?: number; fee?: string; rail?: string } = {}) {
    await raw.query(
      `INSERT INTO payment_intents (id, party_id, direction, amount, currency, wallet_id, rail, status, idempotency_key, created_at, settled_at, withdrawal_fee)
       VALUES ($1, $2, 'WITHDRAWAL', '1000.00', 'KES', 'wal_w', $3, $4, $1, now() - make_interval(mins => $5),
               CASE WHEN $6::int IS NULL THEN NULL ELSE now() - make_interval(mins => $5) + make_interval(mins => $6::int) END, $7)`,
      [id, over.party ?? 'party_1', over.rail ?? 'mpesa', over.status ?? 'PROCESSING', ageMin, over.settledAfterMin ?? null, over.fee ?? null],
    );
  }

  beforeAll(async () => {
    raw = new Pool({ connectionString: TEST_DATABASE_URL });
    db = new DbService(config({ DATABASE_URL: TEST_DATABASE_URL }));
    await db.onModuleInit();
  });
  afterAll(async () => {
    await db.onModuleDestroy();
    await raw.end();
  });
  beforeEach(async () => {
    await raw.query('TRUNCATE outbox, audit_outbox, withdrawal_promises, payment_intents CASCADE');
    Object.values(ledger).forEach((fn) => fn.mockClear());
    relay.kick.mockClear();
  });

  it('pays exactly once for a withdrawal past 30 minutes, even with two concurrent drains', async () => {
    await withdrawal('pi_late', 31);
    await Promise.all([poller().drain(), poller().drain()]);

    expect(movements()).toEqual([['PROMO_CREDIT', '100.00', 'promise:pi_late']]);
    expect(await promiseRow('pi_late')).toMatchObject({ credit_amount: '100.00', fee_refund: null });
    expect((await promiseRow('pi_late')).paid_at).not.toBeNull();
    expect(await events('withdrawal.promise_paid')).toEqual([{ party_id: 'party_1', payload: expect.objectContaining({ amount: '100.00', currency: 'KES' }) }]);
  });

  it('pays nothing for a fast withdrawal, and nothing for a rail other than M-Pesa', async () => {
    await withdrawal('pi_fast', 5);
    await withdrawal('pi_quick', 29, { status: 'SETTLED', settledAfterMin: 2 });
    await withdrawal('pi_bank', 40, { rail: 'stub' });
    await poller().drain();
    expect(ledger.postProductMovement).not.toHaveBeenCalled();
    expect((await raw.query('SELECT 1 FROM withdrawal_promises')).rowCount).toBe(0);
  });

  it('alerts ops once at 20 minutes and does not pay yet', async () => {
    await withdrawal('pi_slow', 21);
    await poller().drain();
    await poller().drain();
    expect(await events('withdrawal.late')).toEqual([{ party_id: '', payload: expect.objectContaining({ intentId: 'pi_slow' }) }]);
    expect(ledger.postProductMovement).not.toHaveBeenCalled();
    expect((await promiseRow('pi_slow')).flagged_at).not.toBeNull();
  });

  it('pays after an earlier alert once the deadline passes', async () => {
    await withdrawal('pi_slow', 21);
    await poller().drain();
    await raw.query(`UPDATE payment_intents SET created_at = now() - interval '31 minutes' WHERE id = 'pi_slow'`);
    await poller().drain();
    expect(movements()).toEqual([['PROMO_CREDIT', '100.00', 'promise:pi_slow']]);
    expect(await events('withdrawal.late')).toHaveLength(1);
  });

  it('records a second late withdrawal the same day for the same customer without paying it', async () => {
    await withdrawal('pi_a', 45);
    await withdrawal('pi_b', 35);
    await poller().drain();
    expect(movements()).toEqual([['PROMO_CREDIT', '100.00', 'promise:pi_a']]);
    expect(await promiseRow('pi_b')).toMatchObject({ paid_at: null, skipped_reason: expect.stringContaining('already') });
    await poller().drain(); // the skip is final: not retried
    expect(ledger.postProductMovement).toHaveBeenCalledTimes(1);

    await withdrawal('pi_other', 40, { party: 'party_2' });
    await poller().drain();
    expect(movements()).toContainEqual(['PROMO_CREDIT', '100.00', 'promise:pi_other']);
  });

  it('refunds the fee only when one was charged, on top of the credit', async () => {
    await withdrawal('pi_fee', 40, { status: 'SETTLED', settledAfterMin: 35, fee: '15.00' });
    await withdrawal('pi_nofee', 40, { party: 'party_2', status: 'SETTLED', settledAfterMin: 35, fee: '0' });
    await poller().drain();
    expect(movements()).toEqual(
      expect.arrayContaining([
        ['PROMO_CREDIT', '100.00', 'promise:pi_fee'],
        ['PROMO_CREDIT', '15.00', 'promise-fee:pi_fee'],
        ['PROMO_CREDIT', '100.00', 'promise:pi_nofee'],
      ]),
    );
    expect(movements()).toHaveLength(3);
    expect(await promiseRow('pi_fee')).toMatchObject({ fee_refund: '15.00' });
    expect(await promiseRow('pi_nofee')).toMatchObject({ fee_refund: '0' });
  });

  it('refunds the fee after a paid withdrawal finally settles, and keeps the credit', async () => {
    await withdrawal('pi_late', 40);
    await poller().drain();
    expect((await promiseRow('pi_late')).fee_refund).toBeNull();

    await raw.query(`UPDATE payment_intents SET status = 'SETTLED', settled_at = now(), withdrawal_fee = '15.00' WHERE id = 'pi_late'`);
    await poller().drain();
    expect(movements()).toEqual([
      ['PROMO_CREDIT', '100.00', 'promise:pi_late'],
      ['PROMO_CREDIT', '15.00', 'promise-fee:pi_late'],
    ]);
    expect(await promiseRow('pi_late')).toMatchObject({ fee_refund: '15.00' });
    await poller().drain();
    expect(ledger.postProductMovement).toHaveBeenCalledTimes(2);
  });

  it('leaves the row unpaid when the ledger fails and pays on the next pass', async () => {
    await withdrawal('pi_late', 40);
    ledger.postProductMovement.mockRejectedValueOnce(new LedgerError('boom', 503, ''));
    await poller().drain();
    expect((await promiseRow('pi_late')).paid_at).toBeNull();
    expect(await events('withdrawal.promise_paid')).toHaveLength(0);

    await poller().drain();
    expect((await promiseRow('pi_late')).paid_at).not.toBeNull();
    expect(await events('withdrawal.promise_paid')).toHaveLength(1);
  });

  it('renders settledInSeconds and the promise on the receipt', async () => {
    await withdrawal('pi_late', 40, { status: 'SETTLED', settledAfterMin: 35, fee: '15.00' });
    await poller().drain();
    const intent = (await new IntentsRepository(db).find('pi_late'))!;
    const promise = (await new PromiseRepository(db).forIntents(['pi_late'])).get('pi_late');

    expect(render(intent, promise)).toMatchObject({
      settledInSeconds: 35 * 60,
      promise: { paid: true, creditAmount: { amount: '100.00', currency: 'KES' }, feeRefund: { amount: '15.00' } },
    });
    expect(render({ ...intent, settledAt: null })).toMatchObject({ settledInSeconds: null, promise: null });
  });

  it('computes the public 7-day stats: median, count and payout share', async () => {
    await withdrawal('pi_1', 60, { status: 'SETTLED', settledAfterMin: 2 });
    await withdrawal('pi_2', 60, { status: 'SETTLED', settledAfterMin: 4 });
    await withdrawal('pi_3', 60, { status: 'SETTLED', settledAfterMin: 10 });
    await withdrawal('pi_4', 60, { party: 'party_2' }); // still in flight, past 30 min
    await withdrawal('pi_5', 60, { status: 'FAILED' }); // never arrived: not counted
    await withdrawal('pi_old', 60 * 24 * 8, { status: 'SETTLED', settledAfterMin: 1 }); // outside the window
    await poller().drain(); // pays pi_4's promise (pi_1..3 settled in time)

    const controller = new WithdrawalStatsController(new PromiseRepository(db));
    expect(await controller.stats()).toEqual({ windowDays: 7, count: 4, medianSeconds: 240, promisePayoutShare: 0.25 });
  });
});
