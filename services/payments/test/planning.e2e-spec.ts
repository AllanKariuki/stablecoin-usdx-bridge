import { NotFoundException } from '@nestjs/common';
import { Pool } from 'pg';
import { DbService } from '../src/db/db.service';
import { IntentsRepository } from '../src/intents/intents.repository';
import { SettlementService } from '../src/intents/settlement.service';
import { OutboxRepository } from '../src/outbox/outbox.repository';
import { PlanningRepository } from '../src/planning/planning.repository';
import { PlanningService } from '../src/planning/planning.service';

/**
 * Planning against a real Postgres: spend is a SQL aggregate over settled
 * intents, and the alert dedupe is a primary key inside settlement's
 * transaction. Same test database as the outbox e2e (see there).
 */
const TEST_DATABASE_URL =
  process.env.PAYMENTS_TEST_DATABASE_URL ??
  'postgres://payments:payments@localhost:55433/payments_test?sslmode=disable';

const config = (values: Record<string, unknown>) => ({ get: (key: string) => values[key] }) as never;

describe('planning (real Postgres)', () => {
  let db: DbService;
  let raw: Pool;
  let repo: PlanningRepository;
  let outbox: OutboxRepository;
  let intents: IntentsRepository;
  let n = 0;

  const ledger = {
    withdraw: jest.fn(async () => ({ id: `tx_${++n}`, type: 'FIAT_WITHDRAWAL', status: 'POSTED', created_at: '' })),
    getWallet: jest.fn(async (id: string, actor: string) => ({ id, user_id: actor, currency: 'KES', chain: '', status: 'ACTIVE' })),
    createHold: jest.fn(async () => ({ id: 'hold_1', remaining: '50.00', status: 'ACTIVE' })),
    topUpHold: jest.fn(async () => ({ id: 'hold_1', remaining: '80.00', status: 'ACTIVE' })),
    releaseHold: jest.fn(async () => ({ id: 'hold_1', remaining: '60.00', status: 'ACTIVE' })),
    getHold: jest.fn(async () => ({ id: 'hold_1', remaining: '60.00', status: 'ACTIVE' })),
  };
  const service = () => new PlanningService(repo, db, ledger as never, { assertAmount: jest.fn() } as never);
  const settlement = () =>
    new SettlementService(intents, {} as never, {} as never, ledger as never, db, outbox, { kick: jest.fn() } as never, { withdrawalFee: jest.fn(async () => null), topupCredit: jest.fn(async () => null) } as never);

  /** A settled (or other-status) merchant-less outflow inserted directly. */
  async function outflow(over: { id?: string; party?: string; merchantId?: string | null; amount?: string; currency?: string; settledAt?: Date; status?: string } = {}) {
    const id = over.id ?? `pi_${++n}`;
    await raw.query(
      `INSERT INTO payment_intents (id, party_id, direction, amount, currency, merchant_id, status, idempotency_key, settled_at)
       VALUES ($1,$2,'WITHDRAWAL',$3,$4,$5,$6,$1,$7)`,
      [id, over.party ?? 'party_1', over.amount ?? '10.00', over.currency ?? 'KES', over.merchantId ?? 'mer_kenya_power', over.status ?? 'SETTLED', over.settledAt ?? new Date()],
    );
    return id;
  }
  const events = async () =>
    (await raw.query(`SELECT payload FROM outbox WHERE event = 'budget.threshold' ORDER BY created_at, id`)).rows.map((r) => r.payload);

  beforeAll(async () => {
    raw = new Pool({ connectionString: TEST_DATABASE_URL });
    db = new DbService(config({ DATABASE_URL: TEST_DATABASE_URL }));
    await db.onModuleInit();
    repo = new PlanningRepository(db);
    outbox = new OutboxRepository(db);
    intents = new IntentsRepository(db);
  });

  afterAll(async () => {
    await db.onModuleDestroy();
    await raw.end();
  });

  beforeEach(async () => {
    await raw.query('TRUNCATE outbox, payment_intents, intent_categories, budgets, budget_alerts, savings_goals, goal_movements CASCADE');
    Object.values(ledger).forEach((fn) => fn.mockClear());
  });

  it('lets an override beat the automatic category, for the owner only', async () => {
    const id = await outflow();
    expect((await service().transactions('party_1')).transactions[0]).toMatchObject({ intentId: id, category: 'UTILITIES', counterparty: 'Kenya Power (prepaid)' });

    await service().recategorize('party_1', id, 'SHOPPING');
    expect((await service().transactions('party_1')).transactions[0].category).toBe('SHOPPING');

    await expect(service().recategorize('party_2', id, 'FOOD')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('sums budget spend for that month, category and currency only', async () => {
    const lastMonth = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1) - 86_400_000);
    await service().upsertBudget('party_1', { category: 'UTILITIES', currency: 'KES', monthlyLimit: '100.00' });
    await outflow({ amount: '30.00' });
    await outflow({ amount: '10.00', merchantId: 'mer_jumia' }); // SHOPPING
    await outflow({ amount: '5.00', currency: 'USD' });
    await outflow({ amount: '50.00', settledAt: lastMonth });
    await outflow({ amount: '7.00', status: 'FAILED' });

    const { budgets } = await service().budgets('party_1');
    expect(budgets).toHaveLength(1);
    expect(budgets[0]).toMatchObject({ spent: '30.00', remaining: '70.00', pct: 30 });
  });

  it('enqueues one event per threshold crossed, never twice', async () => {
    await service().upsertBudget('party_1', { category: 'UTILITIES', currency: 'KES', monthlyLimit: '100.00' });
    const settle = async (amount: string) => {
      const id = await outflow({ amount, status: 'PROCESSING', settledAt: undefined });
      await raw.query('UPDATE payment_intents SET settled_at = NULL WHERE id = $1', [id]);
      await settlement().settle((await intents.find(id))!, amount, 'tester');
    };

    await settle('70.00');
    expect(await events()).toHaveLength(0);
    await settle('15.00');
    expect(await events()).toEqual([expect.objectContaining({ partyId: 'party_1', category: 'UTILITIES', currency: 'KES', limit: '100.00', spent: '85.00', threshold: 80 })]);
    await settle('20.00');
    expect((await events()).map((e) => e.threshold)).toEqual([80, 100]);
    await settle('5.00');
    await settle('5.00');
    expect(await events()).toHaveLength(2);
  });

  it('settles normally for a party with no budget', async () => {
    const id = await outflow({ status: 'PROCESSING' });
    await settlement().settle((await intents.find(id))!, '10.00', 'tester');
    expect((await intents.find(id))!.status).toBe('SETTLED');
    expect(await events()).toHaveLength(0);
  });

  it('creates the hold on the first contribution, then tops up, releases and closes', async () => {
    const goal = await service().createGoal('party_1', { name: 'Laptop', walletId: 'wal_1', targetAmount: '100.00' });
    expect(goal).toMatchObject({ currency: 'KES', saved: '0.00', pct: 0, status: 'ACTIVE' });

    await service().contribute('party_1', goal.id, '50.00', 'k1');
    expect(ledger.createHold).toHaveBeenCalledWith({ walletId: 'wal_1', amount: '50.00', reference: goal.id, idempotencyKey: `goal-hold:${goal.id}`, actor: 'party_1' });

    await service().contribute('party_1', goal.id, '30.00', 'k2');
    expect(ledger.topUpHold).toHaveBeenCalledWith({ holdId: 'hold_1', amount: '30.00', idempotencyKey: `goal-topup:${goal.id}:k2`, actor: 'party_1' });

    await service().withdraw('party_1', goal.id, '20.00', 'k3');
    expect(ledger.releaseHold).toHaveBeenCalledWith({ holdId: 'hold_1', amount: '20.00', idempotencyKey: `goal-release:${goal.id}:k3`, actor: 'party_1' });

    expect((await service().goals('party_1')).goals[0]).toMatchObject({ saved: '60.00', pct: 60 });
    expect((await raw.query('SELECT kind FROM goal_movements ORDER BY created_at')).rows.map((r) => r.kind)).toEqual(['CONTRIBUTE', 'CONTRIBUTE', 'WITHDRAW']);

    ledger.releaseHold.mockClear();
    expect((await service().close('party_1', goal.id)).status).toBe('CLOSED');
    expect(ledger.releaseHold).toHaveBeenCalledWith(expect.objectContaining({ holdId: 'hold_1', idempotencyKey: `goal-close:${goal.id}` }));
    expect((ledger.releaseHold.mock.calls as unknown[][])[0][0]).not.toHaveProperty('amount');
  });

  it("404s on another party's goal", async () => {
    const goal = await service().createGoal('party_1', { name: 'Laptop', walletId: 'wal_1', targetAmount: '100.00' });
    await expect(service().contribute('party_2', goal.id, '5.00', 'k')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service().withdraw('party_2', goal.id, '5.00', 'k')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service().close('party_2', goal.id)).rejects.toBeInstanceOf(NotFoundException);
  });
});
