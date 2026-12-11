import { ConflictException, NotFoundException } from '@nestjs/common';
import { Pool } from 'pg';
import { DbService } from '../src/db/db.service';
import { OutboxRepository } from '../src/outbox/outbox.repository';
import { ScheduledController } from '../src/scheduled/scheduled.controller';
import { ScheduledPoller } from '../src/scheduled/scheduled.poller';
import { nextSlot, ScheduledRepository } from '../src/scheduled/scheduled.repository';
import { ScheduledService } from '../src/scheduled/scheduled.service';

/**
 * Scheduled payments against a real Postgres: the lease claim, the
 * exactly-once advance and the month arithmetic all live in SQL. Same test
 * database as the outbox e2e (see there).
 */
const TEST_DATABASE_URL =
  process.env.PAYMENTS_TEST_DATABASE_URL ??
  'postgres://payments:payments@localhost:55433/payments_test?sslmode=disable';

const config = (values: Record<string, unknown>) => ({ get: (key: string) => values[key] }) as never;

describe('scheduled payments (real Postgres)', () => {
  let db: DbService;
  let raw: Pool;
  let repo: ScheduledRepository;
  let outbox: OutboxRepository;

  const created: string[] = [];
  const intents = {
    // Dedupes on the idempotency key, as the real service does.
    create: jest.fn(async (input: { idempotencyKey: string }) => {
      await new Promise((r) => setTimeout(r, 50));
      if (!created.includes(input.idempotencyKey)) created.push(input.idempotencyKey);
      return { id: `pi_${input.idempotencyKey}`, rail: 'internal', status: 'PROCESSING', amount: '10.00' };
    }),
    assertAmount: jest.fn(),
  };
  const intentsRepo = { find: jest.fn(async (id: string) => ({ id, status: 'SETTLED' })) };
  const banks = {
    findBeneficiary: jest.fn(async (id: string) => ({ id, partyId: 'party_1', kind: 'WALLET' })),
  };
  const merchants = {
    find: jest.fn(async (id: string) => ({ id, settlementKind: 'RAIL', status: 'APPROVED' })),
    findApproved: jest.fn(async (id: string) => ({ id, currency: 'USD', referenceLabel: 'Meter number', referencePattern: '^\\d+$', settlementKind: 'RAIL' })),
  };
  const settlement = { settle: jest.fn(async () => undefined) };
  const relay = { kick: jest.fn() };

  const service = () =>
    new ScheduledService(repo, intents as never, intentsRepo as never, banks as never, settlement as never, db, outbox, relay as never, merchants as never);
  const poller = () => new ScheduledPoller(repo, service(), config({ SCHEDULE_POLL_SECONDS: 3600 }));

  async function schedule(over: Partial<Parameters<ScheduledRepository['create']>[0]> = {}) {
    return repo.create({
      partyId: 'party_1',
      beneficiaryId: 'ben_1',
      merchantId: null,
      billReference: null,
      amount: '10.00',
      currency: 'USD',
      sourceWalletId: null,
      description: '',
      frequency: 'ONCE',
      intervalDays: null,
      nextRunAt: new Date(Date.now() - 1000),
      endAt: null,
      remainingRuns: null,
      ...over,
    });
  }
  const row = async (id: string) => (await raw.query('SELECT * FROM scheduled_payments WHERE id = $1', [id])).rows[0];
  const runs = async (id: string) => (await raw.query('SELECT * FROM scheduled_payment_runs WHERE schedule_id = $1', [id])).rows;

  beforeAll(async () => {
    raw = new Pool({ connectionString: TEST_DATABASE_URL });
    db = new DbService(config({ DATABASE_URL: TEST_DATABASE_URL }));
    await db.onModuleInit();
    repo = new ScheduledRepository(db);
    outbox = new OutboxRepository(db);
  });

  afterAll(async () => {
    await db.onModuleDestroy();
    await raw.end();
  });

  beforeEach(async () => {
    await raw.query('TRUNCATE scheduled_payment_runs, scheduled_payments, outbox CASCADE');
    created.length = 0;
    intents.create.mockClear();
    banks.findBeneficiary.mockClear();
  });

  it('runs a due occurrence once when two drains race', async () => {
    const s = await schedule();
    await Promise.all([poller().drain(), poller().drain()]);

    expect(intents.create).toHaveBeenCalledTimes(1);
    expect(intents.create).toHaveBeenCalledWith(expect.objectContaining({ direction: 'TRANSFER', idempotencyKey: `sched:${s.id}:1` }));
    const rs = await runs(s.id);
    expect(rs).toHaveLength(1);
    expect(rs[0]).toMatchObject({ status: 'SUCCEEDED', occurrence: 1, intent_id: `pi_sched:${s.id}:1` });
    expect(await row(s.id)).toMatchObject({ status: 'COMPLETED', runs_done: 1 });
  });

  it('runs a merchant schedule through the merchant branch as a WITHDRAWAL', async () => {
    const s = await schedule({ beneficiaryId: null, merchantId: 'mer_1', billReference: '123' });
    await poller().drain();

    expect(banks.findBeneficiary).not.toHaveBeenCalled();
    expect(intents.create).toHaveBeenCalledWith(
      expect.objectContaining({ direction: 'WITHDRAWAL', merchantId: 'mer_1', billReference: '123', idempotencyKey: `sched:${s.id}:1` }),
    );
    expect(intents.create.mock.calls[0][0]).not.toHaveProperty('beneficiaryId');
  });

  it('retries a failing occurrence, then records FAILED and tells the party after 3 attempts', async () => {
    intents.create.mockRejectedValue(new Error('insufficient funds'));
    const s = await schedule({ frequency: 'WEEKLY' });
    const p = poller();
    const makeDue = () => raw.query('UPDATE scheduled_payments SET next_run_at = now() - interval \'1 second\' WHERE id = $1', [s.id]);

    await p.drain();
    expect(await row(s.id)).toMatchObject({ attempt: 1, runs_done: 0, status: 'ACTIVE' });
    expect((await row(s.id)).next_run_at.getTime()).toBeGreaterThan(Date.now() + 14 * 60_000);
    expect(await runs(s.id)).toHaveLength(0);

    await makeDue();
    await p.drain();
    expect(await row(s.id)).toMatchObject({ attempt: 2, runs_done: 0 });

    await makeDue();
    await p.drain();
    const after = await row(s.id);
    expect(after).toMatchObject({ attempt: 0, runs_done: 1, status: 'ACTIVE' });
    // Moved on to the next week, not retried forever.
    expect(after.next_run_at.getTime()).toBeGreaterThan(Date.now() + 6 * 86_400_000);
    expect(await runs(s.id)).toMatchObject([{ status: 'FAILED', error: 'insufficient funds', occurrence: 1 }]);
    const events = (await raw.query('SELECT event, party_id, payload FROM outbox')).rows;
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ event: 'scheduled_payment.failed', party_id: 'party_1' });
    intents.create.mockImplementation(async (input: { idempotencyKey: string }) => ({ id: input.idempotencyKey, rail: 'internal', status: 'PROCESSING', amount: '10.00' }));
  });

  it.each([
    // [start, now, expected next slot]
    ['2025-01-31T12:00:00Z', '2025-01-31T12:00:01Z', '2025-02-28T12:00:00.000Z'],
    ['2024-01-31T12:00:00Z', '2024-01-31T12:00:01Z', '2024-02-29T12:00:00.000Z'],
    // Anchored on the start: after the clamped February it is back on the 31st.
    ['2025-01-31T12:00:00Z', '2025-03-01T00:00:00Z', '2025-03-31T12:00:00.000Z'],
    // Months missed while paused are skipped, not paid in a batch.
    ['2025-01-15T12:00:00Z', '2025-06-20T00:00:00Z', '2025-07-15T12:00:00.000Z'],
  ])('anchors a monthly schedule started %s at %s on %s', (start, now, next) => {
    expect(nextSlot('MONTHLY', new Date(start), null, new Date(now)).toISOString()).toBe(next);
  });

  it('anchors weekly and every-N-days schedules on the start, not on a retry', () => {
    const start = new Date('2025-01-01T09:00:00Z');
    // A run retried to 10:30 on Jan 1 still lands on the next anchored slot.
    expect(nextSlot('WEEKLY', start, null, new Date('2025-01-01T10:30:00Z')).toISOString()).toBe('2025-01-08T09:00:00.000Z');
    expect(nextSlot('EVERY_N_DAYS', start, 3, new Date('2025-01-05T00:00:00Z')).toISOString()).toBe('2025-01-07T09:00:00.000Z');
  });

  describe('controller', () => {
    const controller = () =>
      new ScheduledController(repo, intents as never, banks as never, {} as never, db, merchants as never);

    it('pauses, resumes and cancels, refusing invalid moves with 409', async () => {
      const c = controller();
      const s = await schedule({ nextRunAt: new Date(Date.now() - 86_400_000) });

      expect((await c.pause('party_1', s.id)).status).toBe('PAUSED');
      await expect(c.pause('party_1', s.id)).rejects.toBeInstanceOf(ConflictException);

      const resumed = await c.resume('party_1', s.id);
      expect(resumed.status).toBe('ACTIVE');
      // A resume doesn't replay the paused time: the missed run is pushed to now.
      expect(new Date(resumed.nextRunAt).getTime()).toBeGreaterThan(Date.now() - 5000);
      await expect(c.resume('party_1', s.id)).rejects.toBeInstanceOf(ConflictException);

      expect((await c.cancel('party_1', s.id)).status).toBe('CANCELLED');
      await expect(c.cancel('party_1', s.id)).rejects.toBeInstanceOf(ConflictException);
      await expect(c.pause('party_1', s.id)).rejects.toBeInstanceOf(ConflictException);
    });

    it('answers 404 for another party\'s schedule', async () => {
      const c = controller();
      const s = await schedule();
      await expect(c.get('party_2', s.id)).rejects.toBeInstanceOf(NotFoundException);
      await expect(c.cancel('party_2', s.id)).rejects.toBeInstanceOf(NotFoundException);
      expect((await row(s.id)).status).toBe('ACTIVE');
    });
  });
});
