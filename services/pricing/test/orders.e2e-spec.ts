import { ConfigService } from '@nestjs/config';
import { HttpStatus } from '@nestjs/common';
import { PlatformException } from '@damp/nest-platform';
import { randomUUID } from 'node:crypto';
import { CoreLedgerClient, LedgerError } from '../src/core-ledger/core-ledger.client';
import { DbService } from '../src/db/db.service';
import { parseRate } from '../src/money/rate';
import { OrdersExecutor } from '../src/orders/orders.executor';
import { OrdersRepository } from '../src/orders/orders.repository';
import { OrdersService } from '../src/orders/orders.service';
import { QuotesService } from '../src/quotes/quotes.service';
import { Aggregator, PricingRateError } from '../src/rates/aggregator';

/**
 * Limit and stop orders against real Postgres (the orders table, the lease
 * claim and the cancel row lock are database properties), with core-ledger,
 * the quote pipeline and the aggregator mocked.
 *
 *   PRICING_TEST_DATABASE_URL=postgres://pricing:pricing@localhost:55433/pricing_test?sslmode=disable \
 *     pnpm --filter @damp/pricing test
 */
const TEST_DATABASE_URL =
  process.env.PRICING_TEST_DATABASE_URL ?? 'postgres://pricing:pricing@localhost:55433/pricing_test?sslmode=disable';

// BTC (8dp) -> USD (2dp): 0.1 BTC at an effective 60000 nets 6000.00.
const BASE = {
  fromWalletId: 'w-btc',
  toWalletId: 'w-usd',
  fromCurrency: 'BTC',
  toCurrency: 'USD',
  amount: '0.1',
  type: 'LIMIT',
  triggerRate: '60000',
};

describe('orders (real Postgres, mocked ledger/quotes/aggregator)', () => {
  let db: DbService;
  let repo: OrdersRepository;
  let service: OrdersService;
  let executor: OrdersExecutor;
  let party: string;

  let mid: bigint | 'stale';
  let quoteNet: string; // what the minted quote nets in USD for 0.1 BTC
  const ledger = {
    createHold: jest.fn(),
    releaseHold: jest.fn(),
    convertFromHold: jest.fn(),
    getHold: jest.fn(),
  };
  const quotes = { create: jest.fn() };
  const aggregator = {
    rateFor: jest.fn(() => {
      if (mid === 'stale') throw new PricingRateError('STALE_PRICE', 'stale');
      return { rate: mid, sources: ['stub'], at: new Date() };
    }),
  };

  beforeAll(async () => {
    db = new DbService({ get: () => TEST_DATABASE_URL } as unknown as ConfigService);
    await db.onModuleInit();
    repo = new OrdersRepository(db);
    service = new OrdersService(
      repo,
      ledger as unknown as CoreLedgerClient,
      quotes as unknown as QuotesService,
      aggregator as unknown as Aggregator,
      db,
    );
    executor = new OrdersExecutor(repo, service, { get: () => 5 } as unknown as ConfigService);
  });

  afterAll(async () => {
    await db.onModuleDestroy();
  });

  beforeEach(async () => {
    // The executor works every party's orders, so leftovers would fill here.
    await db.query('DELETE FROM orders');
    party = `party_${randomUUID()}`;
    mid = parseRate('65000');
    quoteNet = '6500.00';
    jest.resetAllMocks();
    aggregator.rateFor.mockImplementation(() => {
      if (mid === 'stale') throw new PricingRateError('STALE_PRICE', 'stale');
      return { rate: mid, sources: ['stub'], at: new Date() };
    });
    ledger.createHold.mockImplementation(async (i: { reference: string }) => ({ id: `hold-${i.reference}`, currency: 'BTC' }));
    ledger.releaseHold.mockResolvedValue({});
    ledger.getHold.mockResolvedValue({ status: 'ACTIVE' });
    ledger.convertFromHold.mockResolvedValue({ id: 'tx-1' });
    let quoteSeq = 0;
    quotes.create.mockImplementation(async () => ({ quote_id: `q-${++quoteSeq}`, net: quoteNet }));
  });

  const status = async (id: string) => (await service.get(party, id)).status;

  it('places an order: hold created under the order key, order goes OPEN', async () => {
    const order = await service.place(party, BASE);
    expect(order.status).toBe('OPEN');
    expect(order.holdId).toBe(`hold-${order.id}`);
    expect(ledger.createHold).toHaveBeenCalledWith(
      expect.objectContaining({ walletId: 'w-btc', amount: '0.10000000', reference: order.id, userId: party, key: `order-hold:${order.id}` }),
    );
    const { rows } = await db.query(`SELECT action FROM audit_outbox WHERE payload->>'subject_id' = $1`, [order.id]);
    expect(rows.map((r) => r.action)).toEqual(['pricing.order.placed']);
  });

  it('insufficient funds: 409 and the order is FAILED', async () => {
    ledger.createHold.mockRejectedValue(new LedgerError(409, 'INSUFFICIENT_FUNDS', 'nope'));
    await expect(service.place(party, BASE)).rejects.toMatchObject({ status: 409 });
    const [failed] = await service.list(party, 'FAILED');
    expect(failed.failureReason).toBe('INSUFFICIENT_FUNDS');
  });

  it('a transient hold failure leaves PENDING_HOLD and the executor retries it', async () => {
    ledger.createHold.mockRejectedValueOnce(new LedgerError(503, 'LEDGER_ERROR', 'down'));
    const order = await service.place(party, BASE);
    expect(order.status).toBe('PENDING_HOLD');
    await executor.drain();
    expect(await status(order.id)).toBe('OPEN');
  });

  it('refuses USD-X, same currency and a bad trigger before anything is written', async () => {
    await expect(service.place(party, { ...BASE, fromCurrency: 'USDX' })).rejects.toBeInstanceOf(PlatformException);
    await expect(service.place(party, { ...BASE, toCurrency: 'BTC' })).rejects.toBeInstanceOf(PlatformException);
    await expect(service.place(party, { ...BASE, triggerRate: '0' })).rejects.toBeInstanceOf(PlatformException);
    expect(await service.list(party)).toHaveLength(0);
  });

  it('LIMIT fills when the quote nets at least the trigger', async () => {
    const order = await service.place(party, BASE);
    await executor.drain();
    const filled = await service.get(party, order.id);
    expect(filled.status).toBe('FILLED');
    expect(filled.filledRate).toBe('65000');
    expect(filled.filledNet).toBe('6500.00');
    expect(filled.ledgerTransactionId).toBe('tx-1');
    expect(ledger.convertFromHold).toHaveBeenCalledWith(
      expect.objectContaining({ holdId: order.holdId, quoteId: 'q-1', amount: '0.10000000', key: `order-fill:${order.id}:q-1` }),
    );
  });

  it('LIMIT stays OPEN when the mid is short, or the mid clears but the quote after spread does not', async () => {
    const order = await service.place(party, { ...BASE, triggerRate: '66000' });
    await executor.drain();
    expect(quotes.create).not.toHaveBeenCalled();

    mid = parseRate('66100');
    quoteNet = '6560.00'; // effective 65600 < 66000
    await executor.drain();
    expect(quotes.create).toHaveBeenCalledTimes(1);
    expect(ledger.convertFromHold).not.toHaveBeenCalled();
    expect(await status(order.id)).toBe('OPEN');
  });

  it('STOP fills only at or below the trigger', async () => {
    const order = await service.place(party, { ...BASE, type: 'STOP', triggerRate: '60000' });
    await executor.drain();
    expect(ledger.convertFromHold).not.toHaveBeenCalled();

    mid = parseRate('59000');
    quoteNet = '5900.00';
    await executor.drain();
    expect(await status(order.id)).toBe('FILLED');
  });

  it('a stale price skips the order', async () => {
    const order = await service.place(party, BASE);
    mid = 'stale';
    await executor.drain();
    expect(await status(order.id)).toBe('OPEN');
  });

  it('two concurrent drains convert once', async () => {
    const order = await service.place(party, BASE);
    ledger.convertFromHold.mockImplementation(() => new Promise((r) => setTimeout(() => r({ id: 'tx-1' }), 100)));
    const second = new OrdersExecutor(repo, service, { get: () => 5 } as unknown as ConfigService);
    await Promise.all([executor.drain(), second.drain()]);
    expect(ledger.convertFromHold).toHaveBeenCalledTimes(1);
    expect(await status(order.id)).toBe('FILLED');
  });

  it('a terminal ledger refusal fails the order and releases the hold', async () => {
    const order = await service.place(party, BASE);
    ledger.convertFromHold.mockRejectedValue(new LedgerError(400, 'WALLET_OWNER_MISMATCH', 'no'));
    await executor.drain();
    const failed = await service.get(party, order.id);
    expect(failed.status).toBe('FAILED');
    expect(failed.failureReason).toBe('WALLET_OWNER_MISMATCH');
    expect(ledger.releaseHold).toHaveBeenCalledWith(expect.objectContaining({ holdId: order.holdId, key: `order-release:${order.id}` }));
  });

  it('an expired quote is forgotten and the next pass fills under a second quote and key', async () => {
    const order = await service.place(party, BASE);
    ledger.convertFromHold.mockRejectedValueOnce(new LedgerError(409, 'QUOTE_EXPIRED', 'late'));
    await executor.drain();
    expect(await status(order.id)).toBe('OPEN');
    expect((await service.get(party, order.id)).leaseUntil).toBeNull();

    await executor.drain();
    expect(await status(order.id)).toBe('FILLED');
    const keys = ledger.convertFromHold.mock.calls.map((c) => c[0].key);
    expect(keys).toEqual([`order-fill:${order.id}:q-1`, `order-fill:${order.id}:q-2`]);
  });

  it('an outage leaves the order OPEN, and the retry re-sends the identical convert', async () => {
    const order = await service.place(party, BASE);
    ledger.convertFromHold.mockRejectedValueOnce(new LedgerError(502, 'LEDGER_ERROR', 'down'));
    await executor.drain();
    expect(await status(order.id)).toBe('OPEN');
    await executor.drain();
    expect(quotes.create).toHaveBeenCalledTimes(1);
    const [first, second] = ledger.convertFromHold.mock.calls.map((c) => c[0]);
    expect(second).toEqual(first);
    expect(await status(order.id)).toBe('FILLED');
  });

  it('crash after the convert succeeded: the next drain replays the same key and body and marks FILLED', async () => {
    const order = await service.place(party, BASE);
    // The convert lands, then the process dies before the DB update.
    const crash = jest.spyOn(repo, 'settle').mockRejectedValueOnce(new Error('crashed'));
    await executor.drain();
    crash.mockRestore();
    expect(await status(order.id)).toBe('OPEN');

    await executor.drain();
    const [first, second] = ledger.convertFromHold.mock.calls.map((c) => c[0]);
    expect(second).toEqual(first);
    expect(quotes.create).toHaveBeenCalledTimes(1);
    const filled = await service.get(party, order.id);
    expect(filled.status).toBe('FILLED');
    expect(filled.ledgerTransactionId).toBe('tx-1');
  });

  it('HOLD_NOT_ACTIVE on a captured hold means it already converted: FILLED, not FAILED', async () => {
    const order = await service.place(party, BASE);
    ledger.convertFromHold.mockRejectedValue(new LedgerError(409, 'HOLD_NOT_ACTIVE', 'captured'));
    ledger.getHold.mockResolvedValue({ status: 'CAPTURED' });
    await executor.drain();
    const filled = await service.get(party, order.id);
    expect(filled.status).toBe('FILLED');
    expect(filled.filledNet).toBe('6500.00');
    expect(filled.ledgerTransactionId).toBeNull();
    expect(ledger.releaseHold).not.toHaveBeenCalled();
  });

  it('IDEMPOTENCY_KEY_REUSED is a bug signal: the order stays OPEN and nothing is released', async () => {
    const order = await service.place(party, BASE);
    ledger.convertFromHold.mockRejectedValueOnce(new LedgerError(409, 'IDEMPOTENCY_KEY_REUSED', 'bug'));
    await executor.drain();
    expect(await status(order.id)).toBe('OPEN');
    expect(ledger.releaseHold).not.toHaveBeenCalled();
  });

  it('a repeated POST with the same client Idempotency-Key returns the one order', async () => {
    const a = await service.place(party, BASE, 'client-key-1');
    const b = await service.place(party, BASE, 'client-key-1');
    expect(b.id).toBe(a.id);
    expect(ledger.createHold).toHaveBeenCalledTimes(1);
    expect(await service.list(party)).toHaveLength(1);
    const other = await service.place(party, BASE, 'client-key-2');
    expect(other.id).not.toBe(a.id);
  });

  it('an order past its expiry releases the hold and goes EXPIRED', async () => {
    const order = await service.place(party, { ...BASE, triggerRate: '99999' });
    await db.query(`UPDATE orders SET expires_at = now() - interval '1 minute' WHERE id = $1`, [order.id]);
    await executor.drain();
    expect(await status(order.id)).toBe('EXPIRED');
    expect(ledger.releaseHold).toHaveBeenCalledWith(expect.objectContaining({ holdId: order.holdId }));
  });

  it('cancel releases the hold and cancels; a cancelled or filled order cannot be cancelled again', async () => {
    const open = await service.place(party, { ...BASE, triggerRate: '99999' });
    expect((await service.cancel(party, open.id)).status).toBe('CANCELLED');
    expect(ledger.releaseHold).toHaveBeenCalledWith(expect.objectContaining({ holdId: open.holdId }));

    const filled = await service.place(party, BASE);
    await executor.drain();
    await expect(service.cancel(party, filled.id)).rejects.toMatchObject({ status: HttpStatus.CONFLICT });
    await expect(service.cancel(party, open.id)).rejects.toMatchObject({ status: HttpStatus.CONFLICT });
  });

  it('cancel is refused while the executor holds the lease, and another party cannot see the order', async () => {
    const order = await service.place(party, { ...BASE, triggerRate: '99999' });
    await db.query(`UPDATE orders SET lease_until = now() + interval '1 minute' WHERE id = $1`, [order.id]);
    await expect(service.cancel(party, order.id)).rejects.toMatchObject({ status: HttpStatus.CONFLICT });
    await expect(service.cancel('someone-else', order.id)).rejects.toMatchObject({ status: HttpStatus.NOT_FOUND });
  });
});
