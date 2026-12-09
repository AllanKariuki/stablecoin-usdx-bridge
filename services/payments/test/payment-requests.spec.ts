import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InvoicesController } from '../src/invoices/invoices.controller';
import { InvoicesRepository } from '../src/invoices/invoices.repository';

/**
 * Payment requests are invoices with kind = 'REQUEST'. These cover what is
 * new: addressing by email, expiry, and the payer's decline.
 */

const past = () => new Date(Date.now() - 1000);
const future = () => new Date(Date.now() + 86_400_000);

function request(over: Record<string, unknown> = {}) {
  return {
    id: 'inv_1',
    number: 'INV-2026-0001',
    kind: 'REQUEST',
    issuerPartyId: 'party_issuer',
    payerPartyId: 'party_payer',
    amount: '25.00',
    currency: 'USD',
    status: 'OPEN',
    expiresAt: future(),
    payToken: 'tok',
    description: '',
    lineItems: [],
    createdAt: new Date(),
    ...over,
  };
}

function harness(identity: { partyByEmail: jest.Mock } = { partyByEmail: jest.fn(async () => null) }) {
  const created: Array<Record<string, unknown>> = [];
  const repo = {
    find: jest.fn(async () => request({ expiresAt: past() })),
    findByToken: jest.fn(async () => null),
    create: jest.fn(async (input: Record<string, unknown>) => {
      created.push(input);
      return request({ payerPartyId: input.payerPartyId ?? '', expiresAt: input.expiresAt });
    }),
    decline: jest.fn(async (_id: string, payer: string) => (payer === 'party_payer' ? request() : null)),
  };
  const outbox = { enqueue: jest.fn(async () => 'evt_1') };
  const intents = { create: jest.fn() };
  const db = { transaction: jest.fn(async (fn: (q: unknown) => Promise<unknown>) => fn({ query: jest.fn(async () => ({ rows: [] })) })) };
  const controller = new InvoicesController(
    repo as never,
    intents as never,
    {} as never,
    {} as never,
    db as never,
    outbox as never,
    { kick: jest.fn() } as never,
    { get: () => 'http://localhost:5173' } as unknown as ConfigService,
    identity as never,
    {} as never,
    {} as never,
  );
  return { controller, repo, created, outbox, intents };
}

describe('payment requests', () => {
  it('stores the payer party resolved from the email, and notifies them', async () => {
    const identity = { partyByEmail: jest.fn(async () => 'party_payer') };
    const h = harness(identity);

    const out = await h.controller.create('party_issuer', { amount: '25.00', currency: 'USD', kind: 'REQUEST', payerEmail: 'a@b.co' });

    expect(identity.partyByEmail).toHaveBeenCalledWith('a@b.co');
    expect(h.created[0]).toMatchObject({ kind: 'REQUEST', payerPartyId: 'party_payer' });
    expect(h.outbox.enqueue).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ event: 'payment_request.created', partyId: 'party_payer' }));
    // The issuer is never told whether the email matched.
    expect(JSON.stringify(out)).not.toContain('party_payer');
  });

  it('still creates the request when identity is down', async () => {
    const h = harness({ partyByEmail: jest.fn(async () => Promise.reject(new Error('down'))) });
    await h.controller.create('party_issuer', { amount: '25.00', currency: 'USD', kind: 'REQUEST', payerEmail: 'a@b.co' });
    expect(h.created[0]).toMatchObject({ payerPartyId: undefined });
  });

  it('rejects an out-of-range expiry', async () => {
    await expect(
      harness().controller.create('party_issuer', { amount: '1.00', currency: 'USD', kind: 'REQUEST', expiresInDays: 91 }),
    ).rejects.toThrow('expiresInDays');
  });

  it('cannot be paid once expired, and reports EXPIRED', async () => {
    const h = harness();
    await expect(h.controller.pay('party_payer', 'k', 'inv_1', {})).rejects.toBeInstanceOf(NotFoundException);
    expect(h.intents.create).not.toHaveBeenCalled();
    expect(await h.controller.get('party_payer', 'inv_1')).toMatchObject({ status: 'EXPIRED', kind: 'REQUEST' });
  });

  it('does not resolve an expired link', async () => {
    await expect(harness().controller.resolve('tok')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('decline by a non-payer is 404; by the payer it notifies the issuer', async () => {
    const h = harness();
    await expect(h.controller.decline('party_other', 'inv_1')).rejects.toBeInstanceOf(NotFoundException);
    expect(h.outbox.enqueue).not.toHaveBeenCalled();

    expect(await h.controller.decline('party_payer', 'inv_1')).toEqual({ id: 'inv_1', status: 'DECLINED' });
    expect(h.outbox.enqueue).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ event: 'payment_request.declined', partyId: 'party_issuer' }));
  });
});

describe('InvoicesRepository SQL guards', () => {
  const sql = async (run: (repo: InvoicesRepository, q: { query: jest.Mock }) => Promise<unknown>) => {
    const q = { query: jest.fn(async (_sql: string) => ({ rows: [] })) };
    await run(new InvoicesRepository(q as never), q);
    return q.query.mock.calls[0][0];
  };

  it('markPaid only touches OPEN rows, so a request cannot be paid twice', async () => {
    expect(await sql((r, q) => r.markPaid('inv_1', 'pi_1', q as never))).toContain("status = 'OPEN'");
  });

  it('decline and token resolution exclude expired rows', async () => {
    expect(await sql((r, q) => r.decline('inv_1', 'p', q as never))).toContain('expires_at > now()');
    expect(await sql((r) => r.findByToken('t'))).toContain('expires_at > now()');
  });
});
