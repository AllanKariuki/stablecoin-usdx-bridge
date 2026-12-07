import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DbService, Queryable } from '../db/db.service';
import { ScheduleRow } from './schedule';

export type LoanStatus = 'APPLIED' | 'APPROVED' | 'DECLINED' | 'DISBURSED' | 'REPAID' | 'DEFAULTED' | 'WRITTEN_OFF' | 'CANCELLED';

export interface LoanProduct {
  id: string;
  name: string;
  currency: string;
  minAmount: string;
  maxAmount: string;
  termMonthsOptions: number[];
  aprBps: number;
  originationFeeBps: number;
  lateFee: string;
  minScore: number;
  active: boolean;
}

export interface Loan {
  id: string;
  partyId: string;
  productId: string;
  walletId: string;
  currency: string;
  principal: string;
  termMonths: number;
  aprBps: number;
  fee: string;
  status: LoanStatus;
  scoreAtApplication: number;
  decisionNote: string;
  approvals: Array<{ staffId: string; at: string }>;
  declinedBy: string | null;
  disbursedTxId: string | null;
  outstandingPrincipal: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface Installment {
  id: string;
  loanId: string;
  seq: number;
  dueDate: string;
  principalDue: string;
  interestDue: string;
  feeDue: string;
  paidPrincipal: string;
  paidInterest: string;
  paidFee: string;
  status: 'DUE' | 'PAID' | 'OVERDUE';
  paidAt: Date | null;
}

export interface HistoryCounts {
  accountAgeDays: number;
  inflowCount90: number;
  onTime: number;
  late: number;
  defaults: number;
}

type Row = Record<string, any>;

@Injectable()
export class LoansRepository {
  constructor(private readonly db: DbService) {}

  async listProducts(): Promise<LoanProduct[]> {
    const { rows } = await this.db.query<Row>('SELECT * FROM loan_products WHERE active ORDER BY currency, min_score');
    return rows.map(toProduct);
  }

  async findProduct(id: string): Promise<LoanProduct | null> {
    const { rows } = await this.db.query<Row>('SELECT * FROM loan_products WHERE id = $1', [id]);
    return rows[0] ? toProduct(rows[0]) : null;
  }

  /** The counts behind the credit score. Account age runs from the party's first payment intent. */
  async history(partyId: string): Promise<HistoryCounts> {
    const { rows } = await this.db.query<Row>(
      `SELECT
         COALESCE(EXTRACT(DAY FROM now() - (SELECT min(created_at) FROM payment_intents WHERE party_id = $1)), 0)::int AS age,
         (SELECT count(*) FROM payment_intents
           WHERE party_id = $1 AND direction = 'DEPOSIT' AND status = 'SETTLED' AND settled_at >= now() - interval '90 days')::int AS inflows,
         (SELECT count(*) FROM loan_installments i JOIN loans l ON l.id = i.loan_id
           WHERE l.party_id = $1 AND i.status = 'PAID' AND i.paid_at::date <= i.due_date)::int AS on_time,
         (SELECT count(*) FROM loan_installments i JOIN loans l ON l.id = i.loan_id
           WHERE l.party_id = $1 AND (i.status = 'OVERDUE' OR (i.status = 'PAID' AND i.paid_at::date > i.due_date)))::int AS late,
         (SELECT count(*) FROM loans WHERE party_id = $1 AND status IN ('DEFAULTED', 'WRITTEN_OFF'))::int AS defaults`,
      [partyId],
    );
    const r = rows[0];
    return { accountAgeDays: r.age, inflowCount90: r.inflows, onTime: r.on_time, late: r.late, defaults: r.defaults };
  }

  async insertLoan(
    input: Pick<Loan, 'partyId' | 'productId' | 'walletId' | 'currency' | 'principal' | 'termMonths' | 'aprBps' | 'fee' | 'scoreAtApplication'>,
    q: Queryable,
  ): Promise<Loan> {
    const { rows } = await q.query<Row>(
      `INSERT INTO loans (id, party_id, product_id, wallet_id, currency, principal, term_months, apr_bps, fee, score_at_application, outstanding_principal)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$6) RETURNING *`,
      [
        `loan_${randomUUID()}`,
        input.partyId,
        input.productId,
        input.walletId,
        input.currency,
        input.principal,
        input.termMonths,
        input.aprBps,
        input.fee,
        input.scoreAtApplication,
      ],
    );
    return toLoan(rows[0]);
  }

  /** `lock` takes the row lock a state change needs; always pass the transaction's `q` with it. */
  async find(id: string, q: Queryable = this.db, lock = false): Promise<Loan | null> {
    const { rows } = await q.query<Row>(`SELECT * FROM loans WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [id]);
    return rows[0] ? toLoan(rows[0]) : null;
  }

  async listForParty(partyId: string): Promise<Loan[]> {
    const { rows } = await this.db.query<Row>('SELECT * FROM loans WHERE party_id = $1 ORDER BY created_at DESC', [partyId]);
    return rows.map(toLoan);
  }

  async listByStatus(status: LoanStatus): Promise<Loan[]> {
    const { rows } = await this.db.query<Row>('SELECT * FROM loans WHERE status = $1 ORDER BY created_at', [status]);
    return rows.map(toLoan);
  }

  async setStatus(id: string, status: LoanStatus, q: Queryable, extra: { note?: string; declinedBy?: string; disbursedTxId?: string } = {}): Promise<Loan> {
    const { rows } = await q.query<Row>(
      `UPDATE loans SET status = $2, decision_note = COALESCE($3, decision_note), declined_by = COALESCE($4, declined_by),
              disbursed_tx_id = COALESCE($5, disbursed_tx_id), updated_at = now()
        WHERE id = $1 RETURNING *`,
      [id, status, extra.note ?? null, extra.declinedBy ?? null, extra.disbursedTxId ?? null],
    );
    return toLoan(rows[0]);
  }

  async addApproval(id: string, staffId: string, q: Queryable): Promise<Loan> {
    const { rows } = await q.query<Row>(
      `UPDATE loans SET approvals = approvals || $2::jsonb, updated_at = now() WHERE id = $1 RETURNING *`,
      [id, JSON.stringify([{ staffId, at: new Date().toISOString() }])],
    );
    return toLoan(rows[0]);
  }

  async setOutstanding(id: string, outstanding: string, q: Queryable): Promise<void> {
    await q.query('UPDATE loans SET outstanding_principal = $2, updated_at = now() WHERE id = $1', [id, outstanding]);
  }

  async insertInstallments(loanId: string, rows: ScheduleRow[], q: Queryable): Promise<void> {
    for (const r of rows) {
      await q.query(
        `INSERT INTO loan_installments (id, loan_id, seq, due_date, principal_due, interest_due) VALUES ($1,$2,$3,$4,$5,$6)`,
        [`inst_${randomUUID()}`, loanId, r.seq, r.dueDate, r.principalDue, r.interestDue],
      );
    }
  }

  async installments(loanId: string, q: Queryable = this.db): Promise<Installment[]> {
    const { rows } = await q.query<Row>(
      `SELECT *, due_date::text AS due_date FROM loan_installments WHERE loan_id = $1 ORDER BY seq`,
      [loanId],
    );
    return rows.map(toInstallment);
  }

  async payInstallment(i: Installment, q: Queryable): Promise<void> {
    await q.query(
      `UPDATE loan_installments SET paid_principal = $2, paid_interest = $3, paid_fee = $4, status = $5, paid_at = $6, interest_due = $7 WHERE id = $1`,
      [i.id, i.paidPrincipal, i.paidInterest, i.paidFee, i.status, i.paidAt, i.interestDue],
    );
  }

  /** Claims the repayment key; false when this loan has already seen it. */
  async claimRepayment(loanId: string, key: string, amount: string, q: Queryable): Promise<boolean> {
    const { rows } = await q.query(
      `INSERT INTO loan_repayments (loan_id, idempotency_key, amount) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING loan_id`,
      [loanId, key, amount],
    );
    return rows.length > 0;
  }

  /**
   * DUE installments of live loans past their due date become OVERDUE and
   * take the product's late fee, once: the status flip is the claim, so a
   * second poller (or a second pass) finds nothing left to flip.
   */
  async markOverdue(q: Queryable): Promise<Array<{ loanId: string; partyId: string; seq: number; dueDate: string; lateFee: string; currency: string }>> {
    const { rows } = await q.query<Row>(
      `UPDATE loan_installments i SET status = 'OVERDUE', fee_due = p.late_fee
         FROM loans l JOIN loan_products p ON p.id = l.product_id
        WHERE i.loan_id = l.id AND l.status = 'DISBURSED' AND i.status = 'DUE' AND i.due_date < current_date
    RETURNING l.id AS loan_id, l.party_id, i.seq, i.due_date::text AS due_date, p.late_fee, l.currency`,
    );
    return rows.map((r) => ({ loanId: r.loan_id, partyId: r.party_id, seq: r.seq, dueDate: r.due_date, lateFee: r.late_fee, currency: r.currency }));
  }

  /** Loans with an installment 90+ days overdue become DEFAULTED. */
  async markDefaulted(q: Queryable): Promise<Loan[]> {
    const { rows } = await q.query<Row>(
      `UPDATE loans SET status = 'DEFAULTED', updated_at = now()
        WHERE status = 'DISBURSED' AND id IN (
              SELECT loan_id FROM loan_installments WHERE status = 'OVERDUE' AND due_date < current_date - 90)
    RETURNING *`,
    );
    return rows.map(toLoan);
  }

  /** Count and outstanding principal by status and currency, for ops. */
  async book(): Promise<Array<{ status: string; currency: string; count: number; outstanding: string }>> {
    const { rows } = await this.db.query<Row>(
      `SELECT status, currency, count(*)::int AS count, COALESCE(sum(outstanding_principal::numeric), 0)::text AS outstanding
         FROM loans GROUP BY status, currency ORDER BY status, currency`,
    );
    return rows as Array<{ status: string; currency: string; count: number; outstanding: string }>;
  }

  async overdueLoans(): Promise<Array<Loan & { overdueInstallments: number; oldestDueDate: string }>> {
    const { rows } = await this.db.query<Row>(
      `SELECT l.*, count(*)::int AS overdue_installments, min(i.due_date)::text AS oldest_due_date
         FROM loans l JOIN loan_installments i ON i.loan_id = l.id AND i.status = 'OVERDUE'
        WHERE l.status IN ('DISBURSED', 'DEFAULTED') GROUP BY l.id ORDER BY min(i.due_date) LIMIT 200`,
    );
    return rows.map((r) => ({ ...toLoan(r), overdueInstallments: r.overdue_installments, oldestDueDate: r.oldest_due_date }));
  }
}

function toProduct(r: Row): LoanProduct {
  return {
    id: r.id,
    name: r.name,
    currency: r.currency,
    minAmount: r.min_amount,
    maxAmount: r.max_amount,
    termMonthsOptions: r.term_months_options,
    aprBps: r.apr_bps,
    originationFeeBps: r.origination_fee_bps,
    lateFee: r.late_fee,
    minScore: r.min_score,
    active: r.active,
  };
}

function toLoan(r: Row): Loan {
  return {
    id: r.id,
    partyId: r.party_id,
    productId: r.product_id,
    walletId: r.wallet_id,
    currency: r.currency,
    principal: r.principal,
    termMonths: r.term_months,
    aprBps: r.apr_bps,
    fee: r.fee,
    status: r.status,
    scoreAtApplication: r.score_at_application,
    decisionNote: r.decision_note,
    approvals: r.approvals,
    declinedBy: r.declined_by,
    disbursedTxId: r.disbursed_tx_id,
    outstandingPrincipal: r.outstanding_principal,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function toInstallment(r: Row): Installment {
  return {
    id: r.id,
    loanId: r.loan_id,
    seq: r.seq,
    dueDate: r.due_date,
    principalDue: r.principal_due,
    interestDue: r.interest_due,
    feeDue: r.fee_due,
    paidPrincipal: r.paid_principal,
    paidInterest: r.paid_interest,
    paidFee: r.paid_fee,
    status: r.status,
    paidAt: r.paid_at,
  };
}
