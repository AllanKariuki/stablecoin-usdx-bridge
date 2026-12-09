import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChargesController } from '../src/invoices/charges.controller';
import { InvoicesController } from '../src/invoices/invoices.controller';

/**
 * A charge is an invoice of kind CHARGE raised by a merchant's owner and paid
 * through the ordinary invoice pay path, which routes it to the merchant.
 */

const merchant = (over: Record<string, unknown> = {}) => ({
  id: 'mer_1', partyId: 'party_co', name: 'Acme', currency: 'USD', settlementKind: 'WALLET', status: 'APPROVED',
  acceptedCurrencies: [{ currency: 'USD', settlementWalletId: 'wal_usd' }, { currency: 'KES', settlementWalletId: 'wal_kes' }, { currency: 'USDX', settlementWalletId: 'wal_x' }], ...over,
});

function charge(over: Record<string, unknown> = {}) {
  return {
    id: 'inv_1', number: 'INV-2026-0001', kind: 'CHARGE', issuerPartyId: 'party_co', payerPartyId: '', amount: '12.50',
    currency: 'USD', status: 'OPEN', expiresAt: new Date(Date.now() + 60_000), merchantId: 'mer_1', payToken: 'tok',
    description: '', lineItems: [], acceptedCurrencies: [], createdAt: new Date(), ...over,
  };
}

const db = { transaction: jest.fn(async (fn: (q: unknown) => Promise<unknown>) => fn({ query: jest.fn(async () => ({ rows: [] })) })) };
const config = { get: () => 'http://localhost:5173' } as unknown as ConfigService;

function charges(m: unknown = merchant()) {
  const repo = {
    create: jest.fn(async (i: Record<string, unknown>) => charge({ expiresAt: i.expiresAt })),
    find: jest.fn(async () => charge()),
  };
  const intents = { assertAmount: jest.fn() };
  const c = new ChargesController(repo as never, { findApproved: jest.fn(async () => m) } as never, intents as never, db as never, config, {} as never);
  return { c, repo };
}

describe('POS charges', () => {
  it('creates a CHARGE in the merchant currency with an expiry and no payer', async () => {
    const { c, repo } = charges();
    const out = await c.create('party_co', 'mer_1', { amount: '12.50', expiresInMinutes: 5 });
    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'CHARGE', merchantId: 'mer_1', currency: 'USD', issuerPartyId: 'party_co' }),
      expect.anything(),
    );
    // The till takes the merchant's other priceable currencies; USD-X can't be priced.
    expect(repo.create.mock.calls[0][0]).toMatchObject({ acceptedCurrencies: ['KES'] });
    expect(out.payLink).toBe('http://localhost:5173/pay/tok');
  });

  it('is 404 for a caller who does not own the merchant, or a RAIL merchant', async () => {
    await expect(charges().c.create('someone_else', 'mer_1', { amount: '1.00' })).rejects.toBeInstanceOf(NotFoundException);
    await expect(charges(merchant({ settlementKind: 'RAIL' })).c.create('party_co', 'mer_1', { amount: '1.00' })).rejects.toBeInstanceOf(NotFoundException);
    await expect(charges(null).c.list('party_co', 'mer_1')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects an out-of-range expiry', async () => {
    await expect(charges().c.create('party_co', 'mer_1', { amount: '1.00', expiresInMinutes: 61 })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('reports EXPIRED, and PAID once settled', async () => {
    const { c, repo } = charges();
    repo.find.mockResolvedValueOnce(charge({ expiresAt: new Date(Date.now() - 1000) }));
    expect((await c.get('party_co', 'mer_1', 'inv_1')).status).toBe('EXPIRED');
    repo.find.mockResolvedValueOnce(charge({ status: 'PAID', paidAt: new Date() }));
    expect((await c.get('party_co', 'mer_1', 'inv_1')).status).toBe('PAID');
  });

  it('is 404 for a charge of another merchant', async () => {
    const { c, repo } = charges();
    repo.find.mockResolvedValueOnce(charge({ merchantId: 'mer_other' }));
    await expect(c.get('party_co', 'mer_1', 'inv_1')).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('paying a charge', () => {
  function payer(inv: Record<string, unknown>) {
    const intents = { create: jest.fn(async () => ({ id: 'pi_1', rail: 'internal', status: 'PROCESSING', amount: '12.50' })) };
    const controller = new InvoicesController(
      { find: jest.fn(async () => inv) } as never,
      intents as never,
      { find: jest.fn(async () => ({ id: 'pi_1', amount: { amount: '12.50' }, createdAt: new Date() })) } as never,
      { settle: jest.fn() } as never,
      {} as never, {} as never, {} as never, config, {} as never, {} as never, {} as never,
    );
    return { controller, intents };
  }

  it('cannot be paid once expired', async () => {
    const h = payer(charge({ expiresAt: new Date(Date.now() - 1000) }));
    await expect(h.controller.pay('party_payer', 'k', 'inv_1', {})).rejects.toBeInstanceOf(NotFoundException);
    expect(h.intents.create).not.toHaveBeenCalled();
  });

  it('records the merchant on the intent, with the invoice number as bill reference', async () => {
    const h = payer(charge());
    await h.controller.pay('party_payer', 'k', 'inv_1', {}).catch(() => undefined);
    expect(h.intents.create).toHaveBeenCalledWith(
      expect.objectContaining({ direction: 'TRANSFER', invoiceId: 'inv_1', merchantId: 'mer_1', billReference: 'INV-2026-0001' }),
    );
  });
});
