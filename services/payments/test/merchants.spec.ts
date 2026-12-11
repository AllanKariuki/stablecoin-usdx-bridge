import { ConfigService } from '@nestjs/config';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { IntentsService } from '../src/intents/intents.service';
import { MerchantsController } from '../src/merchants/merchants.controller';
import { Merchant } from '../src/merchants/merchants.repository';

/**
 * Merchant payments resolve into the same intent locals a beneficiary does:
 * a WALLET merchant is an internal TRANSFER, a RAIL biller moves on its
 * bank's rail. Only APPROVED merchants are payable, and the bill reference
 * must satisfy the merchant's pattern.
 */

const merchant = (over: Partial<Merchant> = {}): Merchant => ({
  id: 'mer_1', partyId: 'party_co', name: 'Acme', category: 'SHOPPING', description: '', currency: 'USD',
  settlementKind: 'WALLET', settlementWalletId: 'wal_acme', acceptedCurrencies: [{ currency: 'USD', settlementWalletId: 'wal_acme' }], bankId: null, accountRef: null,
  referenceLabel: 'Order number', referencePattern: '^\\d{4}$', status: 'APPROVED', reviewNote: '', feeTier: 'STARTER', foundingUntil: null, createdAt: new Date(), ...over,
});

function harness(m: Merchant | null) {
  const created: Array<Record<string, any>> = [];
  const intents = {
    create: jest.fn(async (input: Record<string, any>) => {
      created.push(input);
      return { intent: { id: 'pi_1', status: 'REQUIRES_ACTION', ...input }, created: true };
    }),
    recordRailAccepted: jest.fn(async () => undefined),
    find: jest.fn(async () => ({ id: 'pi_1', status: 'PROCESSING', rail: 'internal' })),
  };
  const service = new IntentsService(
    intents as never,
    { availableBanks: jest.fn(async () => [{ id: 'bank_kcb', rail: 'stub' }]) } as never,
    { ensureWallet: jest.fn(async (party: string, currency: string) => ({ id: 'wal_1', user_id: party, currency, status: 'ACTIVE' })) } as never,
    { get: jest.fn(() => ({ disburse: jest.fn(async () => ({ status: 'PROCESSING', railRef: 'r1' })) })) } as never,
    { transaction: jest.fn(async (fn: (q: unknown) => Promise<unknown>) => fn({ query: jest.fn(async () => ({ rows: [] })) })) } as never,
    { require: jest.fn(async () => undefined) } as never,
    { get: () => undefined } as unknown as ConfigService,
    { findApproved: jest.fn(async () => m) } as never,
    { preview: jest.fn(async () => ({ fee: '0.00', waived: false })) } as never,
  );
  return { service, created };
}

const base = { partyId: 'party_1', amount: '10.00', currency: 'USD', idempotencyKey: 'k1', merchantId: 'mer_1', billReference: '1234' };

describe('paying a merchant', () => {
  it('is 404 for a merchant that is not APPROVED', async () => {
    const h = harness(null);
    await expect(h.service.create({ ...base, direction: 'TRANSFER' })).rejects.toBeInstanceOf(NotFoundException);
    expect(h.created).toHaveLength(0);
  });

  it('skips the reference pattern when paying an invoice (a charge), crediting the settlement wallet', async () => {
    const h = harness(merchant());
    await h.service.create({ ...base, direction: 'TRANSFER', billReference: 'INV-2026-0001', invoiceId: 'inv_1' });
    expect(h.created[0]).toMatchObject({ merchantId: 'mer_1', invoiceId: 'inv_1', metadata: { payeeWalletId: 'wal_acme' } });
  });

  it('is 400 naming the reference label for a bad bill reference', async () => {
    const h = harness(merchant());
    const err = await h.service.create({ ...base, direction: 'TRANSFER', billReference: 'abc' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BadRequestException);
    expect((err as Error).message).toContain('Order number');
    expect(h.created).toHaveLength(0);
  });

  it('is an internal TRANSFER to the settlement wallet for a WALLET merchant', async () => {
    const h = harness(merchant());
    await h.service.create({ ...base, direction: 'TRANSFER' });
    expect(h.created[0]).toMatchObject({
      rail: 'internal', merchantId: 'mer_1', billReference: '1234', metadata: { payeeWalletId: 'wal_acme' },
    });
  });

  it('moves a RAIL biller on its bank rail', async () => {
    const h = harness(merchant({ settlementKind: 'RAIL', settlementWalletId: null, bankId: 'bank_kcb', accountRef: 'biller_x' }));
    await h.service.create({ ...base, direction: 'WITHDRAWAL' });
    expect(h.created[0]).toMatchObject({ rail: 'stub', merchantId: 'mer_1' });
    expect(h.created[0].metadata).toBeUndefined();
  });
});

describe('merchant controller', () => {
  const controller = (over: { wallet?: unknown; review?: unknown } = {}) => {
    const repo = {
      find: jest.fn(async () => merchant({ status: 'PENDING' })),
      review: jest.fn(async () => over.review ?? null),
      apply: jest.fn(async (i: Record<string, unknown>) => merchant({ status: 'PENDING', ...i } as Partial<Merchant>)),
    };
    const ledger = { getWallet: jest.fn(async () => over.wallet ?? null) };
    const db = { transaction: jest.fn(async (fn: (q: unknown) => Promise<unknown>) => fn({ query: jest.fn(async () => ({ rows: [] })) })) };
    return { repo, c: new MerchantsController(repo as never, {} as never, {} as never, {} as never, ledger as never, db as never, { get: () => undefined } as never) };
  };
  const form = { name: 'Acme', category: 'SHOPPING' as const, settlementWalletId: 'wal_x' };

  it('apply is 404 for a wallet the caller does not own', async () => {
    const { c } = controller({ wallet: { id: 'wal_x', user_id: 'someone_else', currency: 'USD' } });
    await expect(c.apply('party_1', form)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('apply takes the currency from the wallet and starts PENDING', async () => {
    const { c, repo } = controller({ wallet: { id: 'wal_x', user_id: 'party_1', currency: 'kes' } });
    const out = await c.apply('party_1', form);
    expect(repo.apply).toHaveBeenCalledWith(expect.objectContaining({ currency: 'KES' }), expect.anything());
    expect(out.status).toBe('PENDING');
  });

  it('apply refuses a pattern that does not compile', async () => {
    const { c } = controller({ wallet: { id: 'wal_x', user_id: 'party_1', currency: 'USD' } });
    await expect(c.apply('party_1', { ...form, referencePattern: '(' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('approve and reject return the moved merchant, and 404 when no transition applies', async () => {
    const ok = controller({ review: merchant({ status: 'APPROVED' }) });
    expect((await ok.c.approve('staff', 'mer_1')).status).toBe('APPROVED');
    expect(ok.repo.review).toHaveBeenCalledWith('mer_1', ['PENDING', 'SUSPENDED'], 'APPROVED', '', expect.anything());

    const none = controller();
    await expect(none.c.reject('staff', 'mer_1', { note: 'no' })).rejects.toBeInstanceOf(NotFoundException);
  });
});
