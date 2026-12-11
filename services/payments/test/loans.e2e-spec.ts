import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Pool } from 'pg';
import { LedgerError } from '../src/core-ledger/core-ledger.client';
import { DbService } from '../src/db/db.service';
import { LoansRepository } from '../src/loans/loans.repository';
import { LoansService } from '../src/loans/loans.service';
import { OutboxRepository } from '../src/outbox/outbox.repository';

/**
 * Loans against a real Postgres (same test database as the outbox e2e); the
 * core-ledger client and KYC gate are mocks.
 */
const TEST_DATABASE_URL =
  process.env.PAYMENTS_TEST_DATABASE_URL ??
  'postgres://payments:payments@localhost:55433/payments_test?sslmode=disable';

const config = (values: Record<string, unknown>) => ({ get: (key: string) => values[key] }) as never;
const AUDIT_CTX = {};

describe('loans (real Postgres)', () => {
  let db: DbService;
  let raw: Pool;
  let n = 0;
  let kycRank = 1;

  const ledger = {
    getWallet: jest.fn(async (id: string, actor: string) => ({ id, user_id: actor, currency: 'KES', chain: '', status: 'ACTIVE' })),
    postProductMovement: jest.fn(async (input: { product: string; amount: string; idempotencyKey: string }) => ({ id: `tx_${++n}`, type: input.product, status: 'POSTED', created_at: '' })),
    listProductMovements: jest.fn(async () => []),
  };
  const kyc = {
    tier: jest.fn(async () => ({ tier: { name: 'TIER_2', rank: kycRank }, tiers: [] })),
    require: jest.fn(async () => undefined),
  };
  const service = () => new LoansService(new LoansRepository(db), db, ledger as never, kyc as never, new OutboxRepository(db), config({ LOAN_DUAL_APPROVAL_THRESHOLD: '100000' }));

  /** Gives a party enough history to clear every product's minimum score. */
  async function seasoned(party: string) {
    await raw.query(
      `INSERT INTO payment_intents (id, party_id, direction, amount, currency, status, idempotency_key, created_at, settled_at)
       SELECT 'pi_' || $1 || g, $1, 'DEPOSIT', '10.00', 'KES', 'SETTLED', 'pi_' || $1 || g, now() - interval '400 days', now() - (g || ' days')::interval
         FROM generate_series(1, 12) g`,
      [party],
    );
  }
  const apply = (party: string, over: Record<string, unknown> = {}) =>
    service().apply(party, { productId: 'lp_quick', amount: '10000.00', termMonths: 3, walletId: 'wal_1', ...over }, AUDIT_CTX);
  const movements = () => ledger.postProductMovement.mock.calls.map(([i]) => [i.product, i.amount, i.idempotencyKey]);
  const events = async (event: string) => (await raw.query(`SELECT payload FROM outbox WHERE event = $1`, [event])).rows;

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
    await raw.query('TRUNCATE outbox, audit_outbox, payment_intents, loan_repayments, loan_installments, loans CASCADE');
    kycRank = 1;
    Object.values(ledger).forEach((fn) => fn.mockClear());
  });

  /** Applies, approves and disburses a 10,000 KES / 3-month quick loan. */
  async function disbursed(party = 'party_1') {
    await seasoned(party);
    const loan = await apply(party);
    return service().approve('staff_1', loan.id, AUDIT_CTX);
  }

  it('declines an application below the product minimum score with 422', async () => {
    // KYC tier 1, no history: 520 + 40 = 560 clears Quick loan (550) but not Salary advance (650).
    await expect(apply('party_1', { productId: 'lp_salary', amount: '10000.00' })).rejects.toMatchObject({ status: 422, response: { code: 'SCORE_TOO_LOW' } });
    expect(await apply('party_1')).toMatchObject({ status: 'APPLIED', scoreAtApplication: 560 });
    await expect(apply('party_1')).rejects.toBeInstanceOf(ConflictException); // one open per product
    await expect(apply('party_2', { amount: '999.00' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(apply('party_2', { termMonths: 6 })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('disburses on approval with the documented ledger keys and generates the schedule', async () => {
    const loan = await disbursed();
    expect(loan).toMatchObject({ status: 'DISBURSED', outstandingPrincipal: '10000.00', fee: '200.00' });
    expect(movements()).toEqual([
      ['LOAN_DISBURSE', '10000.00', `loan-disburse:${loan.id}`],
      ['LOAN_FEE', '200.00', `loan-fee:${loan.id}`],
    ]);
    const detail = await service().get('party_1', loan.id);
    expect(detail.installments).toHaveLength(3);
    expect(detail.installments.reduce((s, i) => s + Number(i.principalDue), 0)).toBeCloseTo(10000, 2);
    expect((await events('loan.disbursed'))[0].payload).toMatchObject({ principal: '10000.00', currency: 'KES' });
    expect((await raw.query(`SELECT 1 FROM audit_outbox WHERE payload::text LIKE '%payments.loan.disbursed%'`)).rowCount).toBe(1);
  });

  it('leaves the loan APPROVED when the ledger fails and re-drives disbursement on a retry', async () => {
    await seasoned('party_1');
    const loan = await apply('party_1');
    ledger.postProductMovement.mockRejectedValueOnce(new LedgerError('boom', 503, ''));
    await expect(service().approve('staff_1', loan.id, AUDIT_CTX)).rejects.toMatchObject({ status: 502 });
    expect((await raw.query('SELECT status FROM loans WHERE id = $1', [loan.id])).rows[0].status).toBe('APPROVED');
    expect(await service().approve('staff_2', loan.id, AUDIT_CTX)).toMatchObject({ status: 'DISBURSED' });
  });

  it('needs two distinct approvers above the dual-approval threshold', async () => {
    await seasoned('party_1');
    kycRank = 3; // 520 + 120 + 60 + 96 clears Salary advance's 650
    const loan = await service().apply('party_1', { productId: 'lp_salary', amount: '150000.00', termMonths: 12, walletId: 'wal_1' }, AUDIT_CTX);
    expect(loan).toMatchObject({ approvals: 0, approvalsRequired: 2 });

    expect(await service().approve('staff_1', loan.id, AUDIT_CTX)).toMatchObject({ status: 'APPLIED', approvals: 1 });
    await expect(service().approve('staff_1', loan.id, AUDIT_CTX)).rejects.toBeInstanceOf(ConflictException);
    expect((await raw.query('SELECT status FROM loans WHERE id = $1', [loan.id])).rows[0].status).toBe('APPLIED');
    expect(ledger.postProductMovement).not.toHaveBeenCalled();

    expect(await service().approve('staff_2', loan.id, AUDIT_CTX)).toMatchObject({ status: 'DISBURSED' });
  });

  it('declines with a note and cancels only while APPLIED', async () => {
    await seasoned('party_1');
    const a = await apply('party_1');
    await expect(service().decline('staff_1', a.id, '', AUDIT_CTX)).rejects.toBeInstanceOf(BadRequestException);
    expect(await service().decline('staff_1', a.id, 'thin file', AUDIT_CTX)).toMatchObject({ status: 'DECLINED', decisionNote: 'thin file' });
    expect((await events('loan.declined'))[0].payload).toMatchObject({ note: 'thin file' });

    const b = await apply('party_1');
    expect(await service().cancel('party_1', b.id, AUDIT_CTX)).toMatchObject({ status: 'CANCELLED' });
    await expect(service().cancel('party_1', b.id, AUDIT_CTX)).rejects.toBeInstanceOf(ConflictException);
  });

  it('hides another party\'s loan behind a 404', async () => {
    const loan = await disbursed();
    await expect(service().get('party_2', loan.id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service().repay('party_2', loan.id, '10.00', 'k1', AUDIT_CTX)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service().cancel('party_2', loan.id, AUDIT_CTX)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('allocates a repayment fee, interest, principal across installments and ends REPAID', async () => {
    const loan = await disbursed();
    const [first, second] = (await service().get('party_1', loan.id)).installments;
    // Installment 1 is overdue and carries a 200 late fee.
    await raw.query(`UPDATE loan_installments SET due_date = current_date - 5 WHERE loan_id = $1 AND seq = 1`, [loan.id]);
    await service().sweep();
    ledger.postProductMovement.mockClear();

    const owed1 = Number(first.principalDue) + Number(first.interestDue) + 200;
    const pay = (owed1 + 50).toFixed(2);
    const after = await service().repay('party_1', loan.id, pay, 'rk1', AUDIT_CTX);
    // The 50 over installment 1 prepays installment 2's principal only: its interest has not accrued.
    expect(movements()).toEqual([
      ['LOAN_FEE', '200.00', `loan-repay:${loan.id}:rk1:LOAN_FEE`],
      ['LOAN_REPAY_INTEREST', first.interestDue, `loan-repay:${loan.id}:rk1:LOAN_REPAY_INTEREST`],
      ['LOAN_REPAY_PRINCIPAL', (Number(first.principalDue) + 50).toFixed(2), `loan-repay:${loan.id}:rk1:LOAN_REPAY_PRINCIPAL`],
    ]);
    const detail = await service().get('party_1', loan.id);
    expect(detail.installments[0].status).toBe('PAID');
    expect(detail.installments[1].status).toBe('DUE');
    expect(detail.installments[1]).toMatchObject({ paidPrincipal: '50.00', paidInterest: '0' });
    // Partial prepayment shrinks installment 2's interest pro rata to its remaining principal.
    expect(Number(detail.installments[1].interestDue)).toBeLessThan(Number(second.interestDue));
    expect(after.status).toBe('DISBURSED');

    // A replay of the same key changes nothing and posts nothing new.
    ledger.postProductMovement.mockClear();
    await service().repay('party_1', loan.id, pay, 'rk1', AUDIT_CTX);
    expect(ledger.postProductMovement).not.toHaveBeenCalled();
    expect((await service().get('party_1', loan.id)).installments[1].paidPrincipal).toBe('50.00');

    // Pay off the rest: the payoff amount is the boundary, one cent more is refused.
    const left = Number((await service().get('party_1', loan.id)).payoffAmount);
    await expect(service().repay('party_1', loan.id, (left + 0.01).toFixed(2), 'rk2', AUDIT_CTX)).rejects.toMatchObject({ status: 422, response: { code: 'OVERPAYMENT' } });
    expect(await service().repay('party_1', loan.id, left.toFixed(2), 'rk3', AUDIT_CTX)).toMatchObject({ status: 'REPAID', outstandingPrincipal: '0.00' });
    // Future interest was waived, not collected.
    const rows = (await raw.query('SELECT seq, interest_due, paid_interest FROM loan_installments WHERE loan_id = $1 AND seq > 1', [loan.id])).rows;
    expect(rows.every((r) => r.interest_due === r.paid_interest)).toBe(true);
    expect((await events('loan.repaid'))).toHaveLength(1);
  });

  it('pays off early at principal plus only the interest already due', async () => {
    const loan = await disbursed();
    const detail = await service().get('party_1', loan.id);
    // Nothing is due yet, so the payoff is the whole principal and no interest.
    expect(detail.payoffAmount).toBe('10000.00');
    ledger.postProductMovement.mockClear();
    expect(await service().repay('party_1', loan.id, '10000.00', 'payoff', AUDIT_CTX)).toMatchObject({ status: 'REPAID', outstandingPrincipal: '0.00' });
    expect(movements().map((m) => m[0])).toEqual(['LOAN_REPAY_PRINCIPAL']);
  });

  it('rejects an overpayment before touching the ledger', async () => {
    const loan = await disbursed();
    ledger.postProductMovement.mockClear();
    await expect(service().repay('party_1', loan.id, '999999.00', 'k', AUDIT_CTX)).rejects.toMatchObject({ status: 422 });
    expect(ledger.postProductMovement).not.toHaveBeenCalled();
    // The failed attempt did not burn the key.
    expect(await service().repay('party_1', loan.id, '100.00', 'k', AUDIT_CTX)).toMatchObject({ status: 'DISBURSED' });
  });

  it('marks an installment overdue and charges the late fee once', async () => {
    const loan = await disbursed();
    await raw.query(`UPDATE loan_installments SET due_date = current_date - 1 WHERE loan_id = $1 AND seq = 1`, [loan.id]);
    expect(await service().sweep()).toEqual({ overdue: 1, defaulted: 0 });
    expect(await service().sweep()).toEqual({ overdue: 0, defaulted: 0 });
    const row = (await raw.query('SELECT status, fee_due FROM loan_installments WHERE loan_id = $1 AND seq = 1', [loan.id])).rows[0];
    expect(row).toEqual({ status: 'OVERDUE', fee_due: '200.00' });
    expect(await events('loan.installment_overdue')).toHaveLength(1);
  });

  it('defaults a loan 90 days after an installment went overdue, then writes it off with the currency', async () => {
    const loan = await disbursed();
    await raw.query(`UPDATE loan_installments SET due_date = current_date - 91 WHERE loan_id = $1 AND seq = 1`, [loan.id]);
    expect(await service().sweep()).toEqual({ overdue: 1, defaulted: 1 });
    expect((await events('loan.defaulted'))[0].payload).toMatchObject({ outstanding: '10000.00' });

    await expect(service().repay('party_1', loan.id, '10.00', 'k', AUDIT_CTX)).rejects.toBeInstanceOf(ConflictException);
    ledger.postProductMovement.mockClear();
    expect(await service().writeOff('staff_1', loan.id, AUDIT_CTX)).toMatchObject({ status: 'WRITTEN_OFF' });
    expect(ledger.postProductMovement).toHaveBeenCalledWith(
      expect.objectContaining({ product: 'LOAN_WRITE_OFF', currency: 'KES', amount: '10000.00', idempotencyKey: `loan-writeoff:${loan.id}` }),
    );
    await expect(service().writeOff('staff_1', loan.id, AUDIT_CTX)).rejects.toBeInstanceOf(ConflictException);
  });

  it('refuses to write off a loan that is not DEFAULTED', async () => {
    const loan = await disbursed();
    await expect(service().writeOff('staff_1', loan.id, AUDIT_CTX)).rejects.toBeInstanceOf(ConflictException);
  });

  it('reports the book by status and currency', async () => {
    const loan = await disbursed();
    await raw.query(`UPDATE loan_installments SET due_date = current_date - 1 WHERE loan_id = $1 AND seq = 1`, [loan.id]);
    await service().sweep();
    const book = await service().book();
    expect(book.byStatus).toEqual([{ status: 'DISBURSED', currency: 'KES', count: 1, outstanding: '10000.00' }]);
    expect(book.overdueCount).toBe(1);
  });
});
