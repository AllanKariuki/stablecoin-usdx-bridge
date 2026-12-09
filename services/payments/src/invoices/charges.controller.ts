import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Post } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditContext, AuditRequest, enqueueAuditEvent } from '@damp/nest-platform';
import { AUDIT, SERVICE } from '../audit/audit-actions';
import { CurrentUser } from '../auth/current-user.decorator';
import { DbService } from '../db/db.service';
import { IntentsRepository } from '../intents/intents.repository';
import { IntentsService } from '../intents/intents.service';
import { receiptOf } from '../merchants/merchant-fee';
import { Merchant, MerchantsRepository } from '../merchants/merchants.repository';
import { PRICEABLE_CURRENCIES, toMoney } from '../money/money';
import { Invoice, InvoicesRepository, isExpired } from './invoices.repository';

/**
 * Point-of-sale charges: invoices of kind CHARGE a company raises against one
 * of its own APPROVED WALLET merchants. Payers pay through the ordinary
 * /invoices/:id/pay path, reached from the QR's pay link.
 */
@Controller('merchants/:merchantId/charges')
export class ChargesController {
  constructor(
    private readonly repo: InvoicesRepository,
    private readonly merchants: MerchantsRepository,
    private readonly intents: IntentsService,
    private readonly db: DbService,
    private readonly config: ConfigService,
    private readonly intentsRepo: IntentsRepository,
  ) {}

  @Post()
  async create(
    @CurrentUser() partyId: string,
    @Param('merchantId') merchantId: string,
    @Body() body: { amount: string; description?: string; expiresInMinutes?: number },
    @AuditContext() audit: AuditRequest = {},
  ) {
    const merchant = await this.owned(partyId, merchantId);
    this.intents.assertAmount(body.amount, merchant.currency);
    const minutes = body.expiresInMinutes ?? 15;
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 60) {
      throw new BadRequestException('expiresInMinutes must be a whole number from 1 to 60');
    }
    // No outbox event: a charge has no payer to notify.
    const charge = await this.db.transaction(async (q) => {
      const created = await this.repo.create(
        {
          issuerPartyId: partyId,
          amount: body.amount,
          currency: merchant.currency,
          description: body.description,
          kind: 'CHARGE',
          merchantId: merchant.id,
          // A till takes whatever its merchant takes; each is priced by
          // price-lock when the payer picks it.
          acceptedCurrencies: merchant.acceptedCurrencies
            .map((a) => a.currency)
            .filter((c) => c !== merchant.currency && PRICEABLE_CURRENCIES.includes(c)),
          expiresAt: new Date(Date.now() + minutes * 60_000),
        },
        q,
      );
      await enqueueAuditEvent(
        q,
        {
          actor: partyId,
          action: AUDIT.invoiceIssued,
          subjectType: 'INVOICE',
          subjectId: created.id,
          service: SERVICE,
          afterState: { number: created.number, amount: created.amount, currency: created.currency, status: created.status, merchantId: merchant.id },
        },
        audit,
      );
      return created;
    });
    return this.render(charge);
  }

  @Get()
  async list(@CurrentUser() partyId: string, @Param('merchantId') merchantId: string) {
    await this.owned(partyId, merchantId);
    const charges = await this.repo.listForMerchant(merchantId);
    // What each paid charge cost the merchant: the settled intent carries the fee.
    const paid = charges.flatMap((c) => (c.paidIntentId ? [c.paidIntentId] : []));
    const receipts = new Map((paid.length ? await this.intentsRepo.findSettled(paid) : []).map((i) => [i.id, receiptOf(i)]));
    return { charges: charges.map((c) => ({ ...this.render(c), receipt: (c.paidIntentId && receipts.get(c.paidIntentId)) || null })) };
  }

  /** What the till polls. */
  @Get(':invoiceId')
  async get(@CurrentUser() partyId: string, @Param('merchantId') merchantId: string, @Param('invoiceId') invoiceId: string) {
    await this.owned(partyId, merchantId);
    const charge = await this.repo.find(invoiceId);
    if (!charge || charge.merchantId !== merchantId) throw new NotFoundException('no such charge');
    return this.render(charge);
  }

  /** 404 unless the caller owns an APPROVED WALLET merchant, so ids can't be probed. */
  private async owned(partyId: string, merchantId: string): Promise<Merchant> {
    const merchant = await this.merchants.findApproved(merchantId);
    if (!merchant || merchant.partyId !== partyId || merchant.settlementKind !== 'WALLET') {
      throw new NotFoundException('no such merchant');
    }
    return merchant;
  }

  private render(c: Invoice) {
    const base = this.config.get<string>('PUBLIC_APP_URL', { infer: true }) ?? 'http://localhost:5173';
    return {
      id: c.id,
      number: c.number,
      amount: toMoney(c.amount, c.currency),
      kind: c.kind,
      status: c.status === 'OPEN' && isExpired(c) ? 'EXPIRED' : c.status,
      expiresAt: c.expiresAt?.toISOString() ?? null,
      description: c.description,
      acceptedCurrencies: c.acceptedCurrencies,
      payLink: c.payToken ? `${base.replace(/\/$/, '')}/pay/${c.payToken}` : null,
      paidAt: c.paidAt?.toISOString() ?? null,
      createdAt: c.createdAt.toISOString(),
    };
  }
}
