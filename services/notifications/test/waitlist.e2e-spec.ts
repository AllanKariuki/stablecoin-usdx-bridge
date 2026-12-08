import { BadRequestException } from '@nestjs/common';
import { Pool } from 'pg';
import { DbService } from '../src/db/db.service';
import { WaitlistController } from '../src/waitlist/waitlist.controller';
import { WaitlistService } from '../src/waitlist/waitlist.service';

/** Real Postgres: the duplicate rule is a unique index, which a mock would not exercise. */
const TEST_DATABASE_URL =
  process.env.NOTIFICATIONS_TEST_DATABASE_URL ??
  'postgres://notifications:notifications@localhost:55433/notifications_test?sslmode=disable';

const config = (values: Record<string, unknown>) => ({ get: (key: string) => values[key] }) as never;

describe('waitlist (real Postgres)', () => {
  let raw: Pool;
  let db: DbService;
  let controller: WaitlistController;
  let n = 0;
  // A fresh IP per call keeps the rate limit out of the other tests' way.
  const join = (body: Record<string, unknown>, ip = `10.0.0.${++n}`) =>
    controller.join({ ip } as never, { name: 'Wanjiru', phone: '0712345678', holdsDollars: 'NO', consent: true, ...body });
  const count = async () => Number((await raw.query('SELECT count(*) FROM waitlist')).rows[0].count);

  beforeAll(async () => {
    raw = new Pool({ connectionString: TEST_DATABASE_URL });
    await raw.query('DROP TABLE IF EXISTS waitlist, schema_migrations CASCADE');
    db = new DbService(config({ DATABASE_URL: TEST_DATABASE_URL }));
    await db.onModuleInit();
  });

  beforeEach(async () => {
    await raw.query('TRUNCATE waitlist');
    controller = new WaitlistController(new WaitlistService(db));
  });

  afterAll(async () => {
    await db.onModuleDestroy();
    await raw.end();
  });

  it('stores a signup with the phone normalised', async () => {
    expect(await join({})).toEqual({ ok: true });
    const { rows } = await raw.query('SELECT phone, consent FROM waitlist');
    expect(rows).toEqual([{ phone: '254712345678', consent: true }]);
    await join({ name: 'B', phone: '+254 112 345 678' });
    expect((await raw.query("SELECT phone FROM waitlist WHERE name = 'B'")).rows[0].phone).toBe('254112345678');
  });

  it.each([
    ['empty name', { name: ' ' }],
    ['name too long', { name: 'x'.repeat(81) }],
    ['no phone or email', { phone: undefined }],
    ['bad phone', { phone: '0612345678' }],
    ['bad email', { phone: undefined, email: 'nope' }],
    ['no consent', { consent: false }],
    ['unknown holdsDollars', { holdsDollars: 'MAYBE' }],
  ])('rejects %s', async (_label, body) => {
    await expect(join(body)).rejects.toBeInstanceOf(BadRequestException);
    expect(await count()).toBe(0);
  });

  it('accepts an email alone', async () => {
    await join({ phone: undefined, email: 'a@b.co' });
    expect(await count()).toBe(1);
  });

  it('answers a honeypot hit with 202 and stores nothing', async () => {
    expect(await join({ website: 'http://spam.example' })).toEqual({ ok: true });
    expect(await count()).toBe(0);
  });

  it('answers a duplicate silently', async () => {
    await join({ phone: undefined, email: 'Dup@Example.com' });
    expect(await join({ phone: undefined, email: 'dup@example.com' })).toEqual({ ok: true });
    await join({ name: 'Other' });
    await join({ name: 'Other again', email: 'x@y.co' });
    expect(await count()).toBe(2);
  });

  it('rate limits one IP after five requests a minute', async () => {
    for (let i = 0; i < 5; i++) await join({ phone: `07000000${10 + i}` }, '9.9.9.9');
    await expect(join({}, '9.9.9.9')).rejects.toMatchObject({ status: 429 });
  });

  it('exports CSV and JSON for staff, neutralising formulas', async () => {
    await join({ name: '=HYPERLINK("x")', source: 'tiktok' });
    const send = jest.fn();
    const res = { type: jest.fn().mockReturnThis(), attachment: jest.fn().mockReturnThis(), send, json: jest.fn() };
    await controller.export('csv', res as never);
    const csv = send.mock.calls[0][0] as string;
    const [header, row] = csv.trim().split('\n');
    expect(header).toBe('name,phone,email,holds_dollars,source,created_at');
    expect(row).toMatch(/^"'=HYPERLINK\(""x""\)",254712345678,,NO,tiktok,/);

    await controller.export(undefined, res as never);
    expect(res.json.mock.calls[0][0].entries[0]).toMatchObject({ holdsDollars: 'NO', source: 'tiktok' });
  });
});
