import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, HttpStatus, NotFoundException, Param, Post } from '@nestjs/common';
import { AuditContext, AuditRequest, enqueueAuditEvent, PlatformException } from '@damp/nest-platform';
import { AUDIT, SERVICE } from '../audit/audit-actions';
import { CurrentUser } from '../auth/current-user.decorator';
import { BanksRepository } from '../banks/banks.repository';
import { CoreLedgerClient } from '../core-ledger/core-ledger.client';
import { DbService } from '../db/db.service';
import { IntentsService } from '../intents/intents.service';
import { MerchantsRepository, referenceMatches } from '../merchants/merchants.repository';
import { toMoney } from '../money/money';
import { Frequency, ScheduledPayment, ScheduledRepository } from './scheduled.repository';

const FREQUENCIES: Frequency[] = ['ONCE', 'WEEKLY', 'MONTHLY', 'EVERY_N_DAYS'];

@Controller('scheduled-payments')
export class ScheduledController {
  constructor(
    private readonly repo: ScheduledRepository,
    private readonly intents: IntentsService,
    private readonly banks: BanksRepository,
    private readonly ledger: CoreLedgerClient,
    private readonly db: DbService,
    private readonly merchants: MerchantsRepository,
  ) {}

  @Get()
  async list(@CurrentUser() partyId: string) {
    const schedules = await this.repo.listForParty(partyId);
    return { scheduledPayments: schedules.map(render) };
  }

  @Post()
  async create(
    @CurrentUser() partyId: string,
    @Body()
    body: {
      // Exactly one of beneficiaryId / merchantId (+ billReference).
      beneficiaryId?: string;
      merchantId?: string;
      billReference?: string;
      amount: string;
      currency: string;
      sourceWalletId?: string;
      description?: string;
      frequency: Frequency;
      intervalDays?: number;
      startAt: string;
      endAt?: string;
      maxRuns?: number;
    },
    @AuditContext() audit: AuditRequest = {},
  ) {
    if (!FREQUENCIES.includes(body.frequency)) throw new BadRequestException(`frequency must be one of ${FREQUENCIES.join(', ')}`);
    this.intents.assertAmount(body.amount, body.currency);

    const startAt = new Date(body.startAt);
    if (Number.isNaN(startAt.getTime()) || startAt.getTime() < Date.now() - 60_000) {
      throw new BadRequestException('startAt must be a valid time that is not in the past');
    }
    const endAt = body.endAt ? new Date(body.endAt) : null;
    if (endAt && (Number.isNaN(endAt.getTime()) || endAt <= startAt)) throw new BadRequestException('endAt must be after startAt');
    const intervalDays = body.intervalDays ?? null;
    if (body.frequency === 'EVERY_N_DAYS') {
      if (!Number.isInteger(intervalDays) || intervalDays! < 1 || intervalDays! > 365) {
        throw new BadRequestException('intervalDays must be a whole number from 1 to 365');
      }
    } else if (intervalDays !== null) {
      throw new BadRequestException('intervalDays only applies to EVERY_N_DAYS');
    }
    const maxRuns = body.maxRuns ?? null;
    if (maxRuns !== null && (!Number.isInteger(maxRuns) || maxRuns < 1)) throw new BadRequestException('maxRuns must be a whole number of at least 1');
    if (body.frequency === 'ONCE' && (endAt || maxRuns !== null)) throw new BadRequestException('a one-off payment has no end date or run count');

    if (!body.beneficiaryId === !body.merchantId) throw new BadRequestException('give exactly one of beneficiaryId or merchantId');
    // Whether the payee is an in-platform wallet, for the USD-X rule below.
    let walletPayee = false;
    if (body.merchantId) {
      const merchant = await this.merchants.findApproved(body.merchantId);
      if (!merchant) throw new NotFoundException('no such merchant');
      if (!referenceMatches(merchant, body.billReference ?? '')) throw new BadRequestException(`invalid ${merchant.referenceLabel}`);
      if (!merchant.acceptedCurrencies.some((a) => a.currency === body.currency.toUpperCase())) {
        throw new PlatformException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'CURRENCY_NOT_ACCEPTED',
          `${merchant.name} accepts ${merchant.acceptedCurrencies.map((a) => a.currency).join(', ')}`,
        );
      }
      walletPayee = merchant.settlementKind === 'WALLET';
    } else {
      const beneficiary = await this.banks.findBeneficiary(body.beneficiaryId!);
      if (!beneficiary || beneficiary.partyId !== partyId) throw new NotFoundException('no such beneficiary');
      walletPayee = beneficiary.kind === 'WALLET';
    }

    if (body.sourceWalletId) {
      const source = await this.ledger.getWallet(body.sourceWalletId, partyId);
      if (!source || source.user_id !== partyId) throw new NotFoundException('no such wallet');
      const src = source.currency.toUpperCase();
      const target = body.currency.toUpperCase();
      // shortcut: the scheduler can't hold a pricing quote across time, so
      // only same-currency sources (and USD-X into USD, which redeems 1:1
      // with no quote) are accepted. Upgrade by minting a fresh quote at run
      // time once pricing can quote on behalf of a party in the background.
      if (src !== target && !(src === 'USDX' && target === 'USD' && walletPayee)) {
        throw new PlatformException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'SCHEDULE_CROSS_CURRENCY_UNSUPPORTED',
          `scheduled payments must be paid from a ${target} wallet; ${src} would need a quote that can't be held until the run`,
        );
      }
    }

    const created = await this.db.transaction(async (q) => {
      const schedule = await this.repo.create(
        {
          partyId,
          beneficiaryId: body.beneficiaryId ?? null,
          merchantId: body.merchantId ?? null,
          billReference: body.merchantId ? body.billReference! : null,
          amount: body.amount,
          currency: body.currency.toUpperCase(),
          sourceWalletId: body.sourceWalletId ?? null,
          description: body.description ?? '',
          frequency: body.frequency,
          intervalDays,
          nextRunAt: startAt,
          endAt,
          remainingRuns: maxRuns,
        },
        q,
      );
      await enqueueAuditEvent(
        q,
        {
          actor: partyId,
          action: AUDIT.scheduledPaymentCreated,
          subjectType: 'SCHEDULED_PAYMENT',
          subjectId: schedule.id,
          service: SERVICE,
          afterState: { ...render(schedule) },
        },
        audit,
      );
      return schedule;
    });
    return render(created);
  }

  @Get(':id')
  async get(@CurrentUser() partyId: string, @Param('id') id: string) {
    const schedule = await this.owned(partyId, id);
    const runs = await this.repo.runsFor(id);
    return {
      ...render(schedule),
      runs: runs.map((r) => ({
        occurrence: r.occurrence,
        intentId: r.intentId,
        status: r.status,
        error: r.error,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  @Post(':id/pause')
  @HttpCode(200)
  async pause(@CurrentUser() partyId: string, @Param('id') id: string) {
    await this.owned(partyId, id);
    return render(await this.move(id, partyId, ['ACTIVE'], 'PAUSED'));
  }

  @Post(':id/resume')
  @HttpCode(200)
  async resume(@CurrentUser() partyId: string, @Param('id') id: string) {
    await this.owned(partyId, id);
    return render(await this.move(id, partyId, ['PAUSED'], 'ACTIVE'));
  }

  @Post(':id/cancel')
  @HttpCode(200)
  async cancel(@CurrentUser() partyId: string, @Param('id') id: string, @AuditContext() audit: AuditRequest = {}) {
    const before = await this.owned(partyId, id);
    return render(await this.move(id, partyId, ['ACTIVE', 'PAUSED'], 'CANCELLED', async (q) => {
      await enqueueAuditEvent(
        q,
        {
          actor: partyId,
          action: AUDIT.scheduledPaymentCancelled,
          subjectType: 'SCHEDULED_PAYMENT',
          subjectId: id,
          service: SERVICE,
          beforeState: { status: before.status },
          afterState: { status: 'CANCELLED' },
        },
        audit,
      );
    }));
  }

  /** A 404 for somebody else's schedule, as for intents, so ids can't be probed. */
  private async owned(partyId: string, id: string): Promise<ScheduledPayment> {
    const schedule = await this.repo.find(id);
    if (!schedule || schedule.partyId !== partyId) throw new NotFoundException('no such scheduled payment');
    return schedule;
  }

  private async move(
    id: string,
    partyId: string,
    from: ScheduledPayment['status'][],
    to: ScheduledPayment['status'],
    audit?: (q: Parameters<Parameters<DbService['transaction']>[0]>[0]) => Promise<void>,
  ): Promise<ScheduledPayment> {
    const moved = await this.db.transaction(async (q) => {
      const row = await this.repo.transition(id, partyId, from, to, q);
      if (row && audit) await audit(q);
      return row;
    });
    if (!moved) throw new ConflictException(`only a ${from.join(' or ')} scheduled payment can become ${to}`);
    return moved;
  }
}

function render(s: ScheduledPayment) {
  return {
    id: s.id,
    beneficiaryId: s.beneficiaryId,
    merchantId: s.merchantId,
    billReference: s.billReference,
    amount: toMoney(s.amount, s.currency),
    sourceWalletId: s.sourceWalletId,
    description: s.description,
    frequency: s.frequency,
    intervalDays: s.intervalDays,
    nextRunAt: s.nextRunAt.toISOString(),
    endAt: s.endAt?.toISOString() ?? null,
    remainingRuns: s.remainingRuns,
    runsDone: s.runsDone,
    status: s.status,
    createdAt: s.createdAt.toISOString(),
  };
}
