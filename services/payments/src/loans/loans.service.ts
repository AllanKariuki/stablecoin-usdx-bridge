import { BadGatewayException, BadRequestException, ConflictException, HttpStatus, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditRequest, enqueueAuditEvent, KycGate, PlatformException } from '@damp/nest-platform';
import { AUDIT, SERVICE } from '../audit/audit-actions';
import { CoreLedgerClient, LedgerError, LedgerTransaction, LoanMovement } from '../core-ledger/core-ledger.client';
import { DbService, Queryable } from '../db/db.service';
import { compareDecimal, decimalsFor, fromScaled, toScaled } from '../money/money';
import { OutboxRepository } from '../outbox/outbox.repository';
import { Installment, Loan, LoanProduct, LoansRepository, LoanStatus } from './loans.repository';
import { allocate, buildSchedule, originationFee, totalOutstanding, totalPayable } from './schedule';
import { CreditScore, scoreOf } from './scoring';

const ledgerMessages: Record<string, string> = {
  INSUFFICIENT_FUNDS: 'not enough available balance in the wallet for that amount',
};

@Injectable()
export class LoansService {
  private readonly logger = new Logger(LoansService.name);
  private readonly minTier: string;
  private readonly dualThreshold: string;

  constructor(
    private readonly repo: LoansRepository,
    private readonly db: DbService,
    private readonly ledger: CoreLedgerClient,
    private readonly kycGate: KycGate,
    private readonly outbox: OutboxRepository,
    config: ConfigService,
  ) {
    this.minTier = config.get<string>('KYC_MIN_TIER_FIAT', { infer: true }) ?? 'TIER_1';
    this.dualThreshold = config.get<string>('LOAN_DUAL_APPROVAL_THRESHOLD', { infer: true }) ?? '100000';
  }

  products() {
    return this.repo.listProducts().then((products) => ({ products: products.filter((p) => p.active) }));
  }

  async creditScore(partyId: string): Promise<CreditScore> {
    const [kyc, history] = await Promise.all([this.kycGate.tier(partyId), this.repo.history(partyId)]);
    return scoreOf({ ...history, kycRank: Number(kyc.tier?.rank ?? 0), kycTier: kyc.tier?.name ?? '' });
  }

  /** The schedule an application would get, without creating anything. */
  async preview(productId: string, amount: string, termMonths: number) {
    const product = await this.product(productId);
    this.assertTerms(product, amount, termMonths);
    const fee = originationFee(amount, product.originationFeeBps, product.currency);
    const schedule = buildSchedule({ principal: amount, currency: product.currency, aprBps: product.aprBps, termMonths, start: new Date() });
    return { currency: product.currency, aprBps: product.aprBps, fee, schedule };
  }

  async apply(partyId: string, body: { productId?: string; amount?: string; termMonths?: number; walletId?: string }, audit: AuditRequest) {
    const product = await this.product(body.productId ?? '');
    const amount = body.amount ?? '';
    const termMonths = Number(body.termMonths);
    this.assertTerms(product, amount, termMonths);
    await this.kycGate.require(partyId, this.minTier);

    const wallet = body.walletId ? await this.ledger.getWallet(body.walletId, partyId) : null;
    if (!wallet || wallet.user_id !== partyId) throw new NotFoundException('no such wallet');
    if (wallet.status !== 'ACTIVE') throw new BadRequestException(`wallet ${wallet.id} is ${wallet.status}; a loan needs an ACTIVE wallet`);
    if (wallet.currency.toUpperCase() !== product.currency) throw new BadRequestException(`${product.name} is paid in ${product.currency}; pick a ${product.currency} wallet`);

    const { score } = await this.creditScore(partyId);
    if (score < product.minScore) {
      throw new PlatformException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'SCORE_TOO_LOW',
        `your credit score of ${score} is below the ${product.minScore} ${product.name} requires`,
      );
    }

    try {
      const loan = await this.db.transaction(async (q) => {
        const created = await this.repo.insertLoan(
          {
            partyId,
            productId: product.id,
            walletId: wallet.id,
            currency: product.currency,
            principal: amount,
            termMonths,
            aprBps: product.aprBps,
            fee: originationFee(amount, product.originationFeeBps, product.currency),
            scoreAtApplication: score,
          },
          q,
        );
        await this.audit(q, partyId, AUDIT.loanApplied, created, audit, { before: null });
        return created;
      });
      return this.render(loan, product);
    } catch (err) {
      if ((err as { code?: string }).code === '23505') throw new ConflictException(`you already have an open application or active loan for ${product.name}`);
      throw err;
    }
  }

  async list(partyId: string) {
    const loans = await this.repo.listForParty(partyId);
    return { loans: await Promise.all(loans.map(async (l) => this.render(l, await this.product(l.productId), await this.nextDue(l)))) };
  }

  async get(partyId: string, loanId: string) {
    const loan = await this.own(partyId, loanId);
    const installments = await this.repo.installments(loan.id);
    const movements = await this.ledger.listProductMovements(loan.id, partyId).catch((err) => {
      this.logger.warn(`ledger movements for ${loan.id} unavailable: ${err instanceof Error ? err.message : String(err)}`);
      return [] as LedgerTransaction[];
    });
    const payoff = loan.status === 'DISBURSED' ? totalPayable(installments, loan.currency, new Date().toISOString().slice(0, 10)) : 0n;
    return {
      ...this.render(loan, await this.product(loan.productId), nextOf(installments)),
      payoffAmount: fromScaled(payoff, decimalsFor(loan.currency)),
      installments: installments.map(renderInstallment),
      movements: movements.map((m) => ({ id: m.id, type: m.type, status: m.status, description: m.description ?? '', createdAt: m.created_at, entries: m.entries ?? [] })),
    };
  }

  async cancel(partyId: string, loanId: string, audit: AuditRequest) {
    await this.own(partyId, loanId);
    const loan = await this.move(loanId, partyId, ['APPLIED'], 'CANCELLED', AUDIT.loanCancelled, audit, {});
    return this.render(loan, await this.product(loan.productId));
  }

  async repay(partyId: string, loanId: string, amount: string, clientKey: string, audit: AuditRequest) {
    const current = await this.own(partyId, loanId);
    const decimals = decimalsFor(current.currency);
    try {
      toScaled(amount, decimals);
    } catch (err) {
      throw new BadRequestException(err instanceof Error ? err.message : 'invalid amount');
    }
    const paying = toScaled(amount, decimals);
    if (paying <= 0n) throw new BadRequestException('amount must be greater than zero');

    const loan = await this.db.transaction(async (q) => {
      // The row lock serialises repayments on one loan, and is held across
      // the ledger calls on purpose: the allocation below is computed from
      // the schedule as it is, and must still be that when it is applied.
      const locked = (await this.repo.find(loanId, q, true))!;
      if (!(await this.repo.claimRepayment(loanId, clientKey, amount, q))) return locked; // a replay
      if (locked.status !== 'DISBURSED') throw new ConflictException(`this loan is ${locked.status} and cannot take a repayment`);

      const installments = await this.repo.installments(loanId, q);
      const today = new Date().toISOString().slice(0, 10);
      if (paying > totalPayable(installments, locked.currency, today)) {
        throw new PlatformException(HttpStatus.UNPROCESSABLE_ENTITY, 'OVERPAYMENT', 'that is more than the payoff amount');
      }
      const result = allocate(installments, paying, locked.currency, new Date(), today);

      // Fee, interest, principal: the order the money is applied in. The
      // keys are per client key and bucket, so a retry replays each posting.
      const buckets: Array<[LoanMovement, bigint]> = [
        ['LOAN_FEE', result.fee],
        ['LOAN_REPAY_INTEREST', result.interest],
        ['LOAN_REPAY_PRINCIPAL', result.principal],
      ];
      await this.ledgerCall(async () => {
        for (const [product, scaled] of buckets) {
          if (scaled === 0n) continue;
          await this.ledger.postProductMovement({
            product,
            walletId: locked.walletId,
            amount: fromScaled(scaled, decimals),
            reference: locked.id,
            idempotencyKey: `loan-repay:${locked.id}:${clientKey}:${product}`,
            actor: locked.partyId,
          });
        }
      });

      for (const i of result.changed) await this.repo.payInstallment(i, q);
      const after = installments.map((i) => result.changed.find((c) => c.id === i.id) ?? i);
      const principalLeft = after.reduce((sum, i) => sum + toScaled(i.principalDue, decimals) - toScaled(i.paidPrincipal, decimals), 0n);
      await this.repo.setOutstanding(loanId, fromScaled(principalLeft, decimals), q);
      const repaid = totalOutstanding(after, locked.currency) === 0n;
      const updated = repaid ? await this.repo.setStatus(loanId, 'REPAID', q) : (await this.repo.find(loanId, q))!;
      await this.audit(q, partyId, AUDIT.loanRepaid, updated, audit, { before: locked.status, metadata: { amount, repaid } });
      if (repaid) await this.event(q, 'loan.repaid', updated);
      return updated;
    });
    return this.render(loan, await this.product(loan.productId), nextOf(await this.repo.installments(loanId)));
  }

  // --- Underwriting -------------------------------------------------------

  async review(status = 'APPLIED') {
    if (!['APPLIED', 'APPROVED', 'DECLINED', 'DISBURSED', 'REPAID', 'DEFAULTED', 'WRITTEN_OFF', 'CANCELLED'].includes(status)) {
      throw new BadRequestException('unknown status');
    }
    const loans = await this.repo.listByStatus(status as LoanStatus);
    return { loans: await Promise.all(loans.map(async (l) => this.render(l, await this.product(l.productId)))) };
  }

  /**
   * One approval, or the last of two for a principal above the dual-approval
   * threshold. The final approval commits APPROVED first and disburses in a
   * second step, so a ledger failure leaves APPROVED behind and approving
   * again re-drives the (idempotent) disbursement.
   */
  async approve(staffId: string, loanId: string, audit: AuditRequest) {
    const approved = await this.db.transaction(async (q) => {
      const loan = await this.repo.find(loanId, q, true);
      if (!loan) throw new NotFoundException('no such loan');
      if (loan.status === 'APPROVED') return loan; // retry after a failed disbursement
      if (loan.status !== 'APPLIED') throw new ConflictException(`this loan is ${loan.status}`);
      if (loan.approvals.some((a) => a.staffId === staffId)) throw new ConflictException('you have already approved this loan; a different underwriter must give the second approval');

      let updated = await this.repo.addApproval(loanId, staffId, q);
      const final = updated.approvals.length >= this.approvalsRequired(updated);
      if (final) updated = await this.repo.setStatus(loanId, 'APPROVED', q);
      await this.audit(q, staffId, AUDIT.loanApproved, updated, audit, { before: loan.status, metadata: { approvals: updated.approvals.length, required: this.approvalsRequired(updated) } });
      if (final) await this.event(q, 'loan.approved', updated);
      return updated;
    });
    if (approved.status !== 'APPROVED') return this.render(approved, await this.product(approved.productId));
    return this.disburse(approved.id, staffId, audit);
  }

  async decline(staffId: string, loanId: string, note: string | undefined, audit: AuditRequest) {
    if (!note?.trim()) throw new BadRequestException('a decline needs a note');
    const loan = await this.move(loanId, staffId, ['APPLIED'], 'DECLINED', AUDIT.loanDeclined, audit, { note: note.trim(), declinedBy: staffId }, 'loan.declined');
    return this.render(loan, await this.product(loan.productId));
  }

  /** Writes off the outstanding principal of a DEFAULTED loan. No wallet moves: the ledger books the loss. */
  async writeOff(staffId: string, loanId: string, audit: AuditRequest) {
    try {
      const loan = await this.db.transaction(async (q) => {
        const locked = await this.repo.find(loanId, q, true);
        if (!locked) throw new NotFoundException('no such loan');
        if (locked.status !== 'DEFAULTED') throw new ConflictException(`only a DEFAULTED loan can be written off; this one is ${locked.status}`);
        if (toScaled(locked.outstandingPrincipal, decimalsFor(locked.currency)) > 0n) {
          await this.ledger.postProductMovement({
            product: 'LOAN_WRITE_OFF',
            currency: locked.currency,
            amount: locked.outstandingPrincipal,
            reference: locked.id,
            idempotencyKey: `loan-writeoff:${locked.id}`,
            actor: staffId,
          });
        }
        const updated = await this.repo.setStatus(loanId, 'WRITTEN_OFF', q);
        await this.audit(q, staffId, AUDIT.loanWrittenOff, updated, audit, { before: locked.status, metadata: { amount: locked.outstandingPrincipal } });
        return updated;
      });
      return this.render(loan, await this.product(loan.productId));
    } catch (err) {
      if (err instanceof LedgerError) throw new BadGatewayException(`the write-off could not be posted; try again: ${err.message}`);
      throw err;
    }
  }

  async book() {
    const [rows, overdue] = await Promise.all([this.repo.book(), this.repo.overdueLoans()]);
    return {
      byStatus: rows,
      overdueCount: overdue.length,
      overdue: await Promise.all(
        overdue.map(async (l) => ({ ...this.render(l, await this.product(l.productId)), overdueInstallments: l.overdueInstallments, oldestDueDate: l.oldestDueDate })),
      ),
    };
  }

  // --- Disbursement and the sweep -----------------------------------------

  private async disburse(loanId: string, staffId: string, audit: AuditRequest) {
    try {
      const loan = await this.db.transaction(async (q) => {
        const locked = (await this.repo.find(loanId, q, true))!;
        if (locked.status !== 'APPROVED') return locked;
        // Stable keys: a retry after a half-finished attempt replays whatever
        // already posted instead of paying the borrower twice.
        const tx = await this.ledger.postProductMovement({
          product: 'LOAN_DISBURSE',
          walletId: locked.walletId,
          amount: locked.principal,
          reference: locked.id,
          idempotencyKey: `loan-disburse:${locked.id}`,
          actor: locked.partyId,
        });
        if (toScaled(locked.fee, decimalsFor(locked.currency)) > 0n) {
          await this.ledger.postProductMovement({
            product: 'LOAN_FEE',
            walletId: locked.walletId,
            amount: locked.fee,
            reference: locked.id,
            idempotencyKey: `loan-fee:${locked.id}`,
            actor: locked.partyId,
          });
        }
        const schedule = buildSchedule({ principal: locked.principal, currency: locked.currency, aprBps: locked.aprBps, termMonths: locked.termMonths, start: new Date() });
        await this.repo.insertInstallments(locked.id, schedule, q);
        const updated = await this.repo.setStatus(locked.id, 'DISBURSED', q, { disbursedTxId: tx.id });
        await this.audit(q, staffId, AUDIT.loanDisbursed, updated, audit, { before: 'APPROVED', metadata: { txId: tx.id } });
        await this.event(q, 'loan.disbursed', updated, { firstDueDate: schedule[0].dueDate });
        return updated;
      });
      return this.render(loan, await this.product(loan.productId), nextOf(await this.repo.installments(loan.id)));
    } catch (err) {
      if (err instanceof LedgerError) throw new BadGatewayException(`the loan is approved but disbursement failed; approve again to retry: ${err.message}`);
      throw err;
    }
  }

  /** One poller pass: late fees and notices on newly overdue installments, then defaults. */
  async sweep(): Promise<{ overdue: number; defaulted: number }> {
    return this.db.transaction(async (q) => {
      const overdue = await this.repo.markOverdue(q);
      for (const o of overdue) {
        await this.outbox.enqueue(q, {
          event: 'loan.installment_overdue',
          partyId: o.partyId,
          payload: { loanId: o.loanId, seq: o.seq, dueDate: o.dueDate, lateFee: o.lateFee, currency: o.currency },
        });
      }
      const defaulted = await this.repo.markDefaulted(q);
      for (const loan of defaulted) {
        await this.event(q, 'loan.defaulted', loan, { outstanding: loan.outstandingPrincipal });
      }
      return { overdue: overdue.length, defaulted: defaulted.length };
    });
  }

  // --- Helpers --------------------------------------------------------------

  private approvalsRequired(loan: Loan): number {
    return compareDecimal(loan.principal, this.dualThreshold, decimalsFor(loan.currency)) > 0 ? 2 : 1;
  }

  private async product(id: string): Promise<LoanProduct> {
    const product = await this.repo.findProduct(id);
    if (!product || !product.active) throw new NotFoundException('no such loan product');
    return product;
  }

  private assertTerms(product: LoanProduct, amount: string, termMonths: number): void {
    const d = decimalsFor(product.currency);
    try {
      toScaled(amount, d);
    } catch (err) {
      throw new BadRequestException(err instanceof Error ? err.message : 'invalid amount');
    }
    if (compareDecimal(amount, product.minAmount, d) < 0 || compareDecimal(amount, product.maxAmount, d) > 0) {
      throw new BadRequestException(`${product.name} lends ${product.minAmount} to ${product.maxAmount} ${product.currency}`);
    }
    if (!product.termMonthsOptions.includes(termMonths)) {
      throw new BadRequestException(`termMonths must be one of ${product.termMonthsOptions.join(', ')}`);
    }
  }

  /** The caller's own loan; 404 for anyone else's, so ids do not leak. */
  private async own(partyId: string, loanId: string): Promise<Loan> {
    const loan = await this.repo.find(loanId);
    if (!loan || loan.partyId !== partyId) throw new NotFoundException('no such loan');
    return loan;
  }

  /** A status change with its audit event (and optional notification), committed together. */
  private async move(
    loanId: string,
    actor: string,
    from: LoanStatus[],
    to: LoanStatus,
    action: string,
    audit: AuditRequest,
    extra: { note?: string; declinedBy?: string },
    event?: 'loan.declined',
  ): Promise<Loan> {
    return this.db.transaction(async (q) => {
      const locked = await this.repo.find(loanId, q, true);
      if (!locked) throw new NotFoundException('no such loan');
      if (!from.includes(locked.status)) throw new ConflictException(`this loan is ${locked.status}`);
      const updated = await this.repo.setStatus(loanId, to, q, extra);
      await this.audit(q, actor, action, updated, audit, { before: locked.status, metadata: { note: extra.note ?? '' } });
      if (event) await this.event(q, event, updated, { note: extra.note });
      return updated;
    });
  }

  private audit(q: Queryable, actor: string, action: string, loan: Loan, audit: AuditRequest, o: { before: string | null; metadata?: Record<string, unknown> }) {
    return enqueueAuditEvent(
      q,
      {
        actor,
        action,
        subjectType: 'LOAN',
        subjectId: loan.id,
        service: SERVICE,
        beforeState: o.before === null ? undefined : { status: o.before },
        afterState: { status: loan.status, principal: loan.principal, currency: loan.currency },
        metadata: o.metadata,
      },
      audit,
    );
  }

  private async event(q: Queryable, event: 'loan.approved' | 'loan.declined' | 'loan.disbursed' | 'loan.repaid' | 'loan.defaulted', loan: Loan, extra: Record<string, unknown> = {}) {
    const product = await this.repo.findProduct(loan.productId);
    await this.outbox.enqueue(q, {
      event,
      partyId: loan.partyId,
      payload: { loanId: loan.id, product: product?.name ?? '', principal: loan.principal, currency: loan.currency, ...extra },
    });
  }

  private async nextDue(loan: Loan) {
    return loan.status === 'DISBURSED' ? nextOf(await this.repo.installments(loan.id)) : null;
  }

  private async ledgerCall<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      const message = err instanceof LedgerError && err.terminal ? ledgerMessages[err.code] : undefined;
      if (message) throw new ConflictException(message);
      throw err;
    }
  }

  private render(loan: Loan, product: LoanProduct, next: Installment | null = null) {
    return {
      id: loan.id,
      productId: loan.productId,
      productName: product.name,
      walletId: loan.walletId,
      currency: loan.currency,
      principal: loan.principal,
      termMonths: loan.termMonths,
      aprBps: loan.aprBps,
      fee: loan.fee,
      status: loan.status,
      scoreAtApplication: loan.scoreAtApplication,
      decisionNote: loan.decisionNote,
      approvals: loan.approvals.length,
      approvalsRequired: this.approvalsRequired(loan),
      outstandingPrincipal: loan.outstandingPrincipal,
      nextDue: next ? { seq: next.seq, dueDate: next.dueDate, amount: installmentOwed(next, loan.currency) } : null,
      createdAt: loan.createdAt.toISOString(),
    };
  }
}

/** The first installment with anything left to pay. */
function nextOf(installments: Installment[]): Installment | null {
  return installments.find((i) => i.status !== 'PAID') ?? null;
}

function installmentOwed(i: Installment, currency: string): string {
  return fromScaled(totalOutstanding([i], currency), decimalsFor(currency));
}

function renderInstallment(i: Installment) {
  return {
    seq: i.seq,
    dueDate: i.dueDate,
    principalDue: i.principalDue,
    interestDue: i.interestDue,
    feeDue: i.feeDue,
    paidPrincipal: i.paidPrincipal,
    paidInterest: i.paidInterest,
    paidFee: i.paidFee,
    status: i.status,
    paidAt: i.paidAt?.toISOString() ?? null,
  };
}
