import { NotFoundException } from '@nestjs/common';
import { Pool } from 'pg';
import { DbService } from '../src/db/db.service';
import { SupportController } from '../src/support/support.controller';
import { SupportService } from '../src/support/support.service';

/**
 * Real Postgres, like delivery-dedupe: ownership scoping and the status
 * writes are SQL, which a mock would not exercise.
 */
const TEST_DATABASE_URL =
  process.env.NOTIFICATIONS_TEST_DATABASE_URL ??
  'postgres://notifications:notifications@localhost:55433/notifications_test?sslmode=disable';

const config = (values: Record<string, unknown>) => ({ get: (key: string) => values[key] }) as never;

describe('support tickets (real Postgres)', () => {
  let raw: Pool;
  let db: DbService;
  let controller: SupportController;
  const notify = jest.fn(async () => ({ delivered: 2, suppressed: 0 }));

  beforeAll(async () => {
    raw = new Pool({ connectionString: TEST_DATABASE_URL });
    await raw.query('DROP TABLE IF EXISTS support_messages, support_tickets, schema_migrations CASCADE');
    db = new DbService(config({ DATABASE_URL: TEST_DATABASE_URL }));
    await db.onModuleInit();
    controller = new SupportController(new SupportService(db, { notify } as never));
  });

  afterAll(async () => {
    await db.onModuleDestroy();
    await raw.end();
  });

  beforeEach(() => notify.mockClear());

  const open = (party = 'party_1') =>
    controller.create(party, { subject: 'Missing deposit', category: 'PAYMENT', body: 'Where is it?' });

  it("hides another party's ticket behind a 404", async () => {
    const t = await open('party_1');
    await expect(controller.getOwn('party_2', t.id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(controller.reply('party_2', t.id, { body: 'hi' })).rejects.toBeInstanceOf(NotFoundException);
    await expect(controller.close('party_2', t.id)).rejects.toBeInstanceOf(NotFoundException);
    expect((await controller.listOwn('party_2')).tickets).toEqual([]);
    expect((await controller.getOwn('party_1', t.id)).messages).toHaveLength(1);
  });

  it('notifies the owner on a staff reply and records status changes', async () => {
    const t = await open();
    const out = await controller.staffReply('staff_1', t.id, { body: 'Looking into it' });

    expect(out.ticket.status).toBe('PENDING_CUSTOMER');
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'support.reply',
        partyId: 'party_1',
        dedupeKey: `support:${out.messageId}`,
      }),
    );

    const thread = await controller.getAny(t.id);
    expect(thread.messages.map((m) => [m.authorKind, m.body])).toEqual([
      ['CUSTOMER', 'Where is it?'],
      ['STAFF', 'Looking into it'],
      ['SYSTEM', 'Status changed to PENDING_CUSTOMER'],
    ]);
  });

  it('resolve, customer reopen, close, then rejects replies', async () => {
    const t = await open();
    expect((await controller.resolve('staff_1', t.id)).ticket.status).toBe('RESOLVED');
    expect((await controller.reply('party_1', t.id, { body: 'Still broken' })).ticket.status).toBe('OPEN');
    expect((await controller.close('party_1', t.id)).ticket.status).toBe('CLOSED');
    await expect(controller.reply('party_1', t.id, { body: 'x' })).rejects.toMatchObject({ status: 409 });
    await expect(controller.staffReply('staff_1', t.id, { body: 'x' })).rejects.toMatchObject({ status: 409 });
  });

  it('queue filters by status and assignee; validates input', async () => {
    const t = await open('party_3');
    await controller.assign('staff_9', t.id);
    const mine = await controller.queue('staff_9', 'OPEN', 'me');
    expect(mine.tickets.map((x) => x.id)).toContain(t.id);
    expect((await controller.queue('staff_8', undefined, 'unassigned')).tickets.map((x) => x.id)).not.toContain(t.id);
    await expect(controller.create('p', { subject: 'x', category: 'PAYMENT', body: 'b' })).rejects.toMatchObject({ status: 400 });
    await expect(controller.reply('party_3', t.id, { body: '' })).rejects.toMatchObject({ status: 400 });
  });
});
