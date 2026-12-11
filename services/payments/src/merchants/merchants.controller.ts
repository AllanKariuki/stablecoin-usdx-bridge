import { BadRequestException, Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { AuditContext, AuditRequest, enqueueAuditEvent } from '@damp/nest-platform';
import { AUDIT, SERVICE } from '../audit/audit-actions';
import { CurrentUser, IdempotencyKey } from '../auth/current-user.decorator';
import { CoreLedgerClient } from '../core-ledger/core-ledger.client';
import { DbService } from '../db/db.service';
import { render as renderIntent } from '../intents/intents.controller';
import { IntentsRepository } from '../intents/intents.repository';
import { IntentsService } from '../intents/intents.service';
import { SettlementService } from '../intents/settlement.service';
import { CATEGORIES, Merchant, MerchantCategory, MerchantsRepository, MerchantStatus, referenceMatches } from './merchants.repository';

/**
 * The merchant directory. Route order matters: the fixed paths (saved,
 * payments, mine, review, apply) are declared before `:merchantId`.
 */
@Controller('merchants')
export class MerchantsController {
  constructor(
    private readonly repo: MerchantsRepository,
    private readonly intents: IntentsService,
    private readonly intentsRepo: IntentsRepository,
    private readonly settlement: SettlementService,
    private readonly ledger: CoreLedgerClient,
    private readonly db: DbService,
  ) {}

  @Get()
  async list(@Query('category') category?: string, @Query('q') q?: string) {
    const merchants = await this.repo.listApproved(category || undefined, q?.trim() || undefined);
    return { merchants: merchants.map(render) };
  }

  // --- Saved merchants ----------------------------------------------------

  @Get('saved')
  async saved(@CurrentUser() partyId: string) {
    return { saved: (await this.repo.savedFor(partyId)).map(renderSaved) };
  }

  @Post('saved')
  async save(@CurrentUser() partyId: string, @Body() body: { merchantId: string; billReference: string; nickname?: string }) {
    const merchant = await this.approved(body.merchantId);
    this.assertReference(merchant, body.billReference);
    return renderSaved(await this.repo.save(partyId, merchant.id, body.billReference, body.nickname ?? ''));
  }

  @Delete('saved/:savedId')
  @HttpCode(200)
  async unsave(@CurrentUser() partyId: string, @Param('savedId') savedId: string) {
    if (!(await this.repo.unsave(partyId, savedId))) throw new NotFoundException('no such saved merchant');
    return { id: savedId, removed: true };
  }

  @Get('payments')
  async payments(@CurrentUser() partyId: string) {
    const intents = await this.intentsRepo.listMerchantPayments(partyId);
    const names = await this.repo.namesFor([...new Set(intents.map((i) => i.merchantId!))]);
    return { payments: intents.map((i) => ({ ...renderIntent(i), merchantName: names.get(i.merchantId!) ?? '' })) };
  }

  // --- Company applications -----------------------------------------------

  @Post('apply')
  async apply(
    @CurrentUser() partyId: string,
    @Body()
    body: {
      name: string;
      category: MerchantCategory;
      description?: string;
      settlementWalletId: string;
      referenceLabel?: string;
      referencePattern?: string;
    },
    @AuditContext() audit: AuditRequest = {},
  ) {
    if (!body.name?.trim()) throw new BadRequestException('name is required');
    if (!CATEGORIES.includes(body.category)) throw new BadRequestException(`category must be one of ${CATEGORIES.join(', ')}`);
    if (body.referencePattern !== undefined) {
      try {
        if (body.referencePattern.length > 200) throw new Error('too long');
        new RegExp(body.referencePattern);
      } catch {
        throw new BadRequestException('referencePattern must be a valid regular expression of at most 200 characters');
      }
    }
    // The wallet is where customers' money lands, so it must be the
    // applicant's own; a 404 either way so ids can't be probed.
    const wallet = await this.ledger.getWallet(body.settlementWalletId, partyId);
    if (!wallet || wallet.user_id !== partyId) throw new NotFoundException('no such wallet');

    const merchant = await this.db.transaction(async (q) => {
      const created = await this.repo.apply(
        {
          partyId,
          name: body.name.trim(),
          category: body.category,
          description: body.description ?? '',
          currency: wallet.currency.toUpperCase(),
          settlementWalletId: wallet.id,
          referenceLabel: body.referenceLabel,
          referencePattern: body.referencePattern,
        },
        q,
      );
      await enqueueAuditEvent(
        q,
        {
          actor: partyId,
          action: AUDIT.merchantApplied,
          subjectType: 'MERCHANT',
          subjectId: created.id,
          service: SERVICE,
          afterState: { name: created.name, category: created.category, currency: created.currency, status: created.status },
        },
        audit,
      );
      return created;
    });
    return render(merchant);
  }

  @Get('mine')
  async mine(@CurrentUser() partyId: string) {
    return { merchants: (await this.repo.listForParty(partyId)).map(render) };
  }

  // --- Staff review -------------------------------------------------------

  @Get('review')
  async review(@Query('status') status?: string) {
    const s = (status ?? 'PENDING') as MerchantStatus;
    if (!['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'].includes(s)) throw new BadRequestException('unknown status');
    return { merchants: (await this.repo.listByStatus(s)).map(render) };
  }

  @Post(':merchantId/approve')
  @HttpCode(200)
  approve(@CurrentUser() staff: string, @Param('merchantId') id: string, @AuditContext() audit: AuditRequest = {}) {
    return this.move(staff, id, ['PENDING', 'SUSPENDED'], 'APPROVED', '', AUDIT.merchantApproved, audit);
  }

  @Post(':merchantId/reject')
  @HttpCode(200)
  reject(@CurrentUser() staff: string, @Param('merchantId') id: string, @Body() body: { note?: string }, @AuditContext() audit: AuditRequest = {}) {
    return this.move(staff, id, ['PENDING'], 'REJECTED', body?.note ?? '', AUDIT.merchantRejected, audit);
  }

  @Post(':merchantId/suspend')
  @HttpCode(200)
  suspend(@CurrentUser() staff: string, @Param('merchantId') id: string, @Body() body: { note?: string }, @AuditContext() audit: AuditRequest = {}) {
    return this.move(staff, id, ['APPROVED'], 'SUSPENDED', body?.note ?? '', AUDIT.merchantSuspended, audit);
  }

  // --- Pay ----------------------------------------------------------------

  @Post(':merchantId/pay')
  async pay(
    @CurrentUser() partyId: string,
    @IdempotencyKey() idempotencyKey: string,
    @Param('merchantId') id: string,
    @Body() body: { billReference: string; amount: string; currency?: string; sourceWalletId?: string; sourceAmount?: string; quoteId?: string },
    @AuditContext() audit: AuditRequest = {},
  ) {
    const merchant = await this.approved(id);
    const intent = await this.intents.create({
      partyId,
      // Same rule as scheduled payments: in-platform payees are TRANSFERs,
      // everything that leaves the platform is a WITHDRAWAL.
      direction: merchant.settlementKind === 'WALLET' ? 'TRANSFER' : 'WITHDRAWAL',
      merchantId: merchant.id,
      billReference: body.billReference,
      amount: body.amount,
      currency: body.currency ?? merchant.currency,
      description: `${merchant.name} ${body.billReference}`,
      idempotencyKey,
      sourceWalletId: body.sourceWalletId,
      sourceAmount: body.sourceAmount,
      quoteId: body.quoteId,
      audit,
    });
    if (intent.rail === 'internal' && intent.status === 'PROCESSING') {
      await this.settlement.settle(intent, intent.amount, partyId, audit);
      return renderIntent((await this.intentsRepo.find(intent.id))!);
    }
    return renderIntent(intent);
  }

  @Get(':merchantId')
  async get(@Param('merchantId') id: string) {
    return render(await this.approved(id));
  }

  private async approved(id: string): Promise<Merchant> {
    const merchant = await this.repo.findApproved(id);
    if (!merchant) throw new NotFoundException('no such merchant');
    return merchant;
  }

  private assertReference(merchant: Merchant, reference: string): void {
    if (!referenceMatches(merchant, reference ?? '')) throw new BadRequestException(`invalid ${merchant.referenceLabel}`);
  }

  /** A status change and its audit event commit together, as for invoice void(). */
  private async move(
    actor: string,
    id: string,
    from: MerchantStatus[],
    to: MerchantStatus,
    note: string,
    action: string,
    audit: AuditRequest,
  ) {
    const moved = await this.db.transaction(async (q) => {
      const before = await this.repo.find(id, q);
      const row = await this.repo.review(id, from, to, note, q);
      if (!row) return null;
      await enqueueAuditEvent(
        q,
        {
          actor,
          action,
          subjectType: 'MERCHANT',
          subjectId: id,
          service: SERVICE,
          beforeState: { status: before!.status },
          afterState: { status: to },
          metadata: { note },
        },
        audit,
      );
      return row;
    });
    if (!moved) throw new NotFoundException(`no such merchant that can become ${to}`);
    return render(moved);
  }
}

function render(m: Merchant) {
  return {
    id: m.id,
    name: m.name,
    category: m.category,
    description: m.description,
    currency: m.currency,
    settlementKind: m.settlementKind,
    referenceLabel: m.referenceLabel,
    referencePattern: m.referencePattern,
    status: m.status,
    reviewNote: m.reviewNote,
    createdAt: m.createdAt.toISOString(),
  };
}

function renderSaved(s: { id: string; merchantId: string; billReference: string; nickname: string; createdAt: Date }) {
  return { ...s, createdAt: s.createdAt.toISOString() };
}
