import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { HttpStatus } from '@nestjs/common';
import { PlatformException } from '@damp/nest-platform';
import { BanksRepository } from '../src/banks/banks.repository';
import { DbService } from '../src/db/db.service';
import { IntentsRepository } from '../src/intents/intents.repository';
import { IntentsService } from '../src/intents/intents.service';
import { SettlementService } from '../src/intents/settlement.service';
import { InvoicesController } from '../src/invoices/invoices.controller';
import { InvoicesRepository } from '../src/invoices/invoices.repository';
import { MerchantsRepository } from '../src/merchants/merchants.repository';
import { OutboxRepository } from '../src/outbox/outbox.repository';

/**
 * Pay directly in any held currency, against a real Postgres (payments_test):
 * the backfill, merchants that accept several currencies, and an invoice paid
 * in an alternative currency through a price-lock. core-ledger and pricing
 * are stand-ins; what is under test is which wallet is credited, in which
 * currency, and that the lock is spent exactly with the invoice going PAID.
 */
const TEST_DATABASE_URL =
  process.env.PAYMENTS_TEST_DATABASE_URL ??
  'postgres://payments:payments@localhost:55433/payments_test?sslmode=disable';

const config = (values: Record<string, unknown>) => ({ get: (key: string) => values[key] }) as never;

describe('pay directly (real Postgres)', () => {
  let db: DbService;
  let invoices: InvoicesRepository;
  let merchants: MerchantsRepository;
  let intentsRepo: IntentsRepository;
  let intents: IntentsService;
  let controller: InvoicesController;
  const pricing = { rate: jest.fn(async (_base: string, _quote: string): Promise<string> => '0.007712') };
  const transfers: Array<Record<string, unknown>> = [];

  // Every party has one wallet per currency, named after both.
  const wallet = (party: string, currency: string) => ({ id: `wal_${party}_${currency}`, user_id: party, currency, chain: '', status: 'ACTIVE' });
  const ledger = {
    ensureWallet: jest.fn(async (party: string, currency: string) => wallet(party, currency)),
    getWallet: jest.fn(async (id: string) => {
      const [, party, currency] = id.split('_');
      return wallet(party, currency);
    }),
    transfer: jest.fn(async (input: Record<string, unknown>) => {
      transfers.push(input);
      return { id: `tx_${randomUUID()}`, type: 'INTERNAL_TRANSFER', status: 'POSTED', created_at: '' };
    }),
  };

  beforeAll(async () => {
    db = new DbService(config({ DATABASE_URL: TEST_DATABASE_URL }));
    await db.onModuleInit();
    invoices = new InvoicesRepository(db);
    merchants = new MerchantsRepository(db);
    intentsRepo = new IntentsRepository(db);
    const banks = new BanksRepository(db);
    const outbox = new OutboxRepository(db);
    const relay = { kick: jest.fn() };
    intents = new IntentsService(
      intentsRepo, banks, ledger as never, {} as never, db,
      { require: jest.fn(async () => undefined) } as never,
      config({ KYC_MIN_TIER_FIAT: 'TIER_1' }),
      merchants,
      { preview: jest.fn(async () => ({ fee: '0.00', waived: false })) } as never,
    );
    const settlement = new SettlementService(
      intentsRepo, banks, invoices, ledger as never, db, outbox, relay as never,
      { withdrawalFee: jest.fn(async () => null), topupCredit: jest.fn(async () => null) } as never,
    );
    controller = new InvoicesController(
      invoices, intents, intentsRepo, settlement, db, outbox, relay as never,
      config({ PUBLIC_APP_URL: 'http://localhost:5173' }), {} as never, ledger as never, pricing as never,
    );
  });
  afterAll(async () => {
    await db.onModuleDestroy();
  });
  beforeEach(() => {
    transfers.length = 0;
    pricing.rate.mockClear();
  });

  async function kesInvoice(issuer: string, accepted: string[] = ['USD']) {
    return (await controller.create(issuer, { amount: '1000.00', currency: 'KES', acceptedCurrencies: accepted })) as { id: string };
  }
  const lockRow = async (id: string) => (await db.query<{ used_at: Date | null }>('SELECT used_at FROM payment_price_locks WHERE id = $1', [id])).rows[0];
  const invoiceStatus = async (id: string) => (await db.query<{ status: string }>('SELECT status FROM invoices WHERE id = $1', [id])).rows[0].status;

  /** A WALLET merchant approved in USD, plus KES if asked. */
  async function merchant(owner: string, extraKes: boolean) {
    const m = await db.transaction((q) =>
      merchants.apply({ partyId: owner, name: `Shop ${randomUUID()}`, category: 'SHOPPING', description: '', currency: 'USD', settlementWalletId: `wal_${owner}_USD` }, q),
    );
    if (extraKes) await merchants.setAccepted(m.id, 'KES', `wal_${owner}_KES`);
    await db.query(`UPDATE merchants SET status = 'APPROVED' WHERE id = $1`, [m.id]);
    return m;
  }

  it('backfills one accepted-currency row per existing WALLET merchant, none for a RAIL biller', async () => {
    const owner = `co${randomUUID().slice(0, 6)}`;
    const m = await merchant(owner, false);
    await db.query('DELETE FROM merchant_accepted_currencies WHERE merchant_id = $1', [m.id]);
    // Re-run the migration's own backfill statement, the one that ran over the pre-existing rows.
    const sql = readFileSync(join(__dirname, '..', 'migrations', '013_pay_direct.sql'), 'utf8');
    await db.query(sql.match(/INSERT INTO merchant_accepted_currencies[\s\S]*?;/)![0]);

    expect((await merchants.find(m.id))!.acceptedCurrencies).toEqual([{ currency: 'USD', settlementWalletId: `wal_${owner}_USD` }]);
    const biller = (await merchants.find('mer_kenya_power'))!;
    expect(biller.acceptedCurrencies).toEqual([{ currency: 'KES', settlementWalletId: null }]);
    const { rows } = await db.query(`SELECT 1 FROM merchant_accepted_currencies WHERE merchant_id = 'mer_kenya_power'`);
    expect(rows).toHaveLength(0);
  });

  it('credits a merchant paid in an accepted currency to that currency\'s settlement wallet, no quote', async () => {
    const owner = `co${randomUUID().slice(0, 6)}`;
    const m = await merchant(owner, true);
    const intent = await intents.create({
      partyId: 'payer1', direction: 'TRANSFER', amount: '500.00', currency: 'KES', merchantId: m.id, billReference: 'x',
      idempotencyKey: randomUUID(), sourceWalletId: 'wal_payer1_KES',
    });
    expect(intent).toMatchObject({ rail: 'internal', currency: 'KES', quoteId: null, metadata: { payeeWalletId: `wal_${owner}_KES` } });
  });

  it('refuses a currency the merchant does not accept, and takes it with an explicit conversion', async () => {
    const owner = `co${randomUUID().slice(0, 6)}`;
    const m = await merchant(owner, false);
    const base = { partyId: 'payer1', direction: 'TRANSFER' as const, amount: '10.00', merchantId: m.id, billReference: 'x' };
    await expect(intents.create({ ...base, currency: 'KES', idempotencyKey: randomUUID() })).rejects.toMatchObject({ status: 422 });
    await expect(intents.create({ ...base, currency: 'KES', idempotencyKey: randomUUID(), sourceWalletId: 'wal_payer1_KES' })).rejects.toBeInstanceOf(PlatformException);

    const converted = await intents.create({
      ...base, currency: 'KES', convertTo: 'USD', idempotencyKey: randomUUID(),
      sourceWalletId: 'wal_payer1_KES', quoteId: 'q_1', sourceAmount: '1300.00',
    });
    expect(converted).toMatchObject({ currency: 'USD', sourceCurrency: 'KES', quoteId: 'q_1', metadata: { payeeWalletId: `wal_${owner}_USD` } });
  });

  describe('invoice price-lock', () => {
    it('rounds the payable amount UP at the currency decimals', async () => {
      const inv = await kesInvoice('issuer1');
      const lock = await controller.priceLock('payer1', inv.id, { currency: 'usd' });
      // 1000 KES x 0.007712 = 7.712 USD, rounded up (never down) to 7.72.
      expect(lock.amount.amount).toBe('7.72');
      expect(pricing.rate).toHaveBeenCalledWith('KES', 'USD');
      expect(new Date(lock.expiresAt).getTime() - Date.now()).toBeGreaterThan(110_000);
    });

    it('refuses a currency the invoice does not accept, and a stale rate leaves no lock behind', async () => {
      const inv = await kesInvoice('issuer1');
      await expect(controller.priceLock('payer1', inv.id, { currency: 'EUR' })).rejects.toMatchObject({ status: 422 });
      pricing.rate.mockRejectedValueOnce(new PlatformException(HttpStatus.UNPROCESSABLE_ENTITY, 'RATE_UNAVAILABLE', 'STALE'));
      await expect(controller.priceLock('payer1', inv.id, { currency: 'USD' })).rejects.toMatchObject({ status: 422 });
      expect((await db.query('SELECT 1 FROM payment_price_locks WHERE invoice_id = $1', [inv.id])).rows).toHaveLength(0);
    });

    it('pays the issuer in the lock currency, marks the invoice PAID and spends the lock once', async () => {
      const inv = await kesInvoice('issuer1');
      const lock = await controller.priceLock('payer1', inv.id, { currency: 'USD' });
      await controller.pay('payer1', randomUUID(), inv.id, { priceLockId: lock.id, sourceWalletId: 'wal_payer1_USD' });

      expect(transfers).toEqual([expect.objectContaining({ fromWalletId: 'wal_payer1_USD', toWalletId: 'wal_issuer1_USD', amount: '7.72' })]);
      expect(await invoiceStatus(inv.id)).toBe('PAID');
      expect((await lockRow(lock.id)).used_at).not.toBeNull();

      // Reopen the invoice to prove the spent lock itself can't price a second payment.
      await db.query(`UPDATE invoices SET status = 'OPEN' WHERE id = $1`, [inv.id]);
      await expect(controller.pay('payer1', randomUUID(), inv.id, { priceLockId: lock.id, sourceWalletId: 'wal_payer1_USD' })).rejects.toMatchObject({ status: 422 });
      expect(transfers).toHaveLength(1);
    });

    it('allows only one live payment per invoice (migration 014)', async () => {
      const inv = await kesInvoice('issuer1');
      const first = await controller.priceLock('payer1', inv.id, { currency: 'USD' });
      await controller.pay('payer1', randomUUID(), inv.id, { priceLockId: first.id, sourceWalletId: 'wal_payer1_USD' });
      // Even if the invoice row were reopened, the settled intent still holds it.
      await db.query(`UPDATE invoices SET status = 'OPEN' WHERE id = $1`, [inv.id]);
      const second = await controller.priceLock('payer2', inv.id, { currency: 'USD' });
      await expect(controller.pay('payer2', randomUUID(), inv.id, { priceLockId: second.id, sourceWalletId: 'wal_payer2_USD' })).rejects.toMatchObject({ status: 409 });
    });

    it('refuses an expired lock and a lock taken by another payer', async () => {
      const inv = await kesInvoice('issuer1');
      const lock = await controller.priceLock('payer1', inv.id, { currency: 'USD' });
      await expect(controller.pay('payer2', randomUUID(), inv.id, { priceLockId: lock.id, sourceWalletId: 'wal_payer2_USD' })).rejects.toMatchObject({ status: 422 });
      await db.query(`UPDATE payment_price_locks SET expires_at = now() - interval '1 second' WHERE id = $1`, [lock.id]);
      await expect(controller.pay('payer1', randomUUID(), inv.id, { priceLockId: lock.id, sourceWalletId: 'wal_payer1_USD' })).rejects.toMatchObject({ status: 422 });
      expect(transfers).toHaveLength(0);
      expect(await invoiceStatus(inv.id)).toBe('OPEN');
    });

    it('refuses a source wallet that is not in the lock currency', async () => {
      const inv = await kesInvoice('issuer1');
      const lock = await controller.priceLock('payer1', inv.id, { currency: 'USD' });
      await expect(controller.pay('payer1', randomUUID(), inv.id, { priceLockId: lock.id, sourceWalletId: 'wal_payer1_KES' })).rejects.toMatchObject({ status: 422 });
      expect(transfers).toHaveLength(0);
    });
  });
});
