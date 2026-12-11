import { BadRequestException, Body, Controller, Get, HttpCode, HttpStatus, Logger, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditContext, AuditRequest, enqueueAuditEvent, PlatformException, Public } from '@damp/nest-platform';
import { AUDIT, SERVICE } from '../audit/audit-actions';
import { CurrentUser, IdempotencyKey } from '../auth/current-user.decorator';
import { CoreLedgerClient } from '../core-ledger/core-ledger.client';
import { IdentityClient } from '../identity/identity.client';
import { DbService } from '../db/db.service';
import { convertRoundUp, PRICEABLE_CURRENCIES, toMoney } from '../money/money';
import { OutboxRelay } from '../outbox/outbox.relay';
import { OutboxRepository } from '../outbox/outbox.repository';
import { render as renderIntent } from '../intents/intents.controller';
import { IntentsRepository } from '../intents/intents.repository';
import { IntentsService } from '../intents/intents.service';
import { SettlementService } from '../intents/settlement.service';
import { PricingClient } from '../pricing/pricing.client';
import { Invoice, InvoicesRepository, isExpired } from './invoices.repository';

/** How long a quoted alternative-currency price holds. */
const LOCK_TTL_SECONDS = 120;

@Controller('invoices')
export class InvoicesController {
  private readonly logger = new Logger(InvoicesController.name);

  constructor(
    private readonly repo: InvoicesRepository,
    private readonly intents: IntentsService,
    private readonly intentsRepo: IntentsRepository,
    private readonly settlement: SettlementService,
    private readonly db: DbService,
    private readonly outbox: OutboxRepository,
    private readonly relay: OutboxRelay,
    private readonly config: ConfigService,
    private readonly identity: IdentityClient,
    private readonly ledger: CoreLedgerClient,
    private readonly pricing: PricingClient,
  ) {}

  @Get()
  async list(@CurrentUser() partyId: string, @Query('role') role?: string, @Query('kind') kind?: string) {
    // Two genuinely different lists, not a filter on one: "invoices I issued"
    // and "invoices I owe" are different objects to a user even when they are
    // the same rows to a database.
    const invoices =
      role === 'payer' ? await this.repo.listPayable(partyId, kind) : await this.repo.listIssued(partyId, kind);
    return { invoices: invoices.map((i) => this.render(i, partyId)) };
  }

  @Get(':id')
  async get(@CurrentUser() partyId: string, @Param('id') id: string) {
    const invoice = await this.repo.find(id);
    if (!invoice || (invoice.issuerPartyId !== partyId && invoice.payerPartyId !== partyId)) {
      throw new NotFoundException('no such invoice');
    }
    return this.render(invoice, partyId);
  }

  @Post()
  async create(
    @CurrentUser() partyId: string,
    @Body()
    body: {
      amount: string;
      currency: string;
      payerPartyId?: string;
      payerEmail?: string;
      payerName?: string;
      dueDate?: string;
      description?: string;
      lineItems?: unknown[];
      kind?: 'INVOICE' | 'REQUEST';
      expiresInDays?: number;
      /** Other currencies the issuer will take, priced at a reference rate by price-lock. */
      acceptedCurrencies?: string[];
    },
    @AuditContext() audit: AuditRequest = {},
  ) {
    const kind = body.kind ?? 'INVOICE';
    if (kind !== 'INVOICE' && kind !== 'REQUEST') throw new BadRequestException('kind must be INVOICE or REQUEST');
    let expiresAt: Date | null = null;
    if (kind === 'REQUEST') {
      const days = body.expiresInDays ?? 14;
      if (!Number.isInteger(days) || days < 1 || days > 90) {
        throw new BadRequestException('expiresInDays must be a whole number from 1 to 90');
      }
      expiresAt = new Date(Date.now() + days * 86_400_000);
    }

    const acceptedCurrencies = [...new Set((body.acceptedCurrencies ?? []).map((c) => String(c).toUpperCase()))].filter((c) => c !== body.currency?.toUpperCase());
    const unpriceable = acceptedCurrencies.find((c) => !PRICEABLE_CURRENCIES.includes(c));
    if (unpriceable) throw new BadRequestException(`${unpriceable} can't be priced; acceptedCurrencies may use ${PRICEABLE_CURRENCIES.join(', ')}`);

    // A payer email that belongs to a DAMP user addresses the request to
    // them. The response never says whether it matched, and an identity
    // outage only costs the in-app delivery: the link still works.
    let payerPartyId = body.payerPartyId;
    if (!payerPartyId && body.payerEmail) {
      try {
        payerPartyId = (await this.identity.partyByEmail(body.payerEmail)) ?? undefined;
      } catch (err) {
        this.logger.warn(`payer email lookup failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // The invoice, its audit event and the event announcing it commit
    // together, so an invoice can't exist that its payer was never going to
    // be told about, or that nobody can say was issued.
    const invoice = await this.db.transaction(async (q) => {
      const created = await this.repo.create({ ...body, acceptedCurrencies, payerPartyId, kind, expiresAt, issuerPartyId: partyId }, q);
      await enqueueAuditEvent(
        q,
        {
          actor: partyId,
          action: AUDIT.invoiceIssued,
          subjectType: 'INVOICE',
          subjectId: created.id,
          service: SERVICE,
          afterState: {
            number: created.number,
            amount: created.amount,
            currency: created.currency,
            status: created.status,
            payerPartyId: created.payerPartyId,
            payerEmail: created.payerEmail,
            dueDate: created.dueDate?.toISOString().slice(0, 10) ?? null,
          },
        },
        audit,
      );
      // Addressed to the payer when there is one. An invoice issued to an
      // email address that isn't a party yet has nobody to notify in-app —
      // the payment link is the notification.
      const notify = created.payerPartyId || partyId;
      // A request nobody was addressed with has no one to tell: telling the
      // requester about their own request would be noise.
      if (kind === 'INVOICE' || created.payerPartyId) {
        await this.outbox.enqueue(q, {
          event: kind === 'REQUEST' ? 'payment_request.created' : 'invoice.issued',
          partyId: notify,
          payload: {
            partyId: notify,
            invoiceId: created.id,
            number: created.number,
            amount: created.amount,
            currency: created.currency,
            payLink: this.payLink(created),
          },
        });
      }
      return created;
    });
    this.relay.kick();

    return this.render(invoice, partyId);
  }

  @Post(':id/void')
  @HttpCode(200)
  async void(@CurrentUser() partyId: string, @Param('id') id: string, @AuditContext() audit: AuditRequest = {}) {
    const voided = await this.db.transaction(async (q) => {
      const before = await this.repo.void(id, partyId, q);
      if (!before) return false;
      await enqueueAuditEvent(
        q,
        {
          actor: partyId,
          action: AUDIT.invoiceVoided,
          subjectType: 'INVOICE',
          subjectId: id,
          service: SERVICE,
          beforeState: { status: before },
          // The payment link is revoked with it; recorded because "could
          // somebody still pay this?" is the question a void answers.
          afterState: { status: 'VOID', payLinkRevoked: true },
        },
        audit,
      );
      return true;
    });
    if (!voided) throw new NotFoundException('no such open invoice');
    // Voiding clears pay_token, so the payment link stops resolving. That is
    // what makes voiding a revocation rather than a label.
    return { id, status: 'VOID' };
  }

  /**
   * The payer refusing a request addressed to them. Only the payer party, only
   * while OPEN and unexpired; 404 for everyone else so it can't be probed.
   */
  @Post(':id/decline')
  @HttpCode(200)
  async decline(@CurrentUser() partyId: string, @Param('id') id: string, @AuditContext() audit: AuditRequest = {}) {
    const declined = await this.db.transaction(async (q) => {
      const invoice = await this.repo.decline(id, partyId, q);
      if (!invoice) return false;
      await enqueueAuditEvent(
        q,
        {
          actor: partyId,
          action: AUDIT.invoiceDeclined,
          subjectType: 'INVOICE',
          subjectId: id,
          service: SERVICE,
          beforeState: { status: 'OPEN' },
          afterState: { status: 'DECLINED', payLinkRevoked: true },
        },
        audit,
      );
      await this.outbox.enqueue(q, {
        event: 'payment_request.declined',
        partyId: invoice.issuerPartyId,
        payload: {
          partyId: invoice.issuerPartyId,
          invoiceId: id,
          number: invoice.number,
          amount: invoice.amount,
          currency: invoice.currency,
        },
      });
      return true;
    });
    if (!declined) throw new NotFoundException('no such open invoice');
    this.relay.kick();
    return { id, status: 'DECLINED' };
  }

  /**
   * Resolving a payment link.
   *
   * Unauthenticated: the token *is* the credential, and the whole point of a
   * payment link is that somebody without an account can open it. It
   * authorizes exactly one thing — seeing and paying this invoice — and only
   * while the invoice is OPEN.
   *
   * The issuer is named but not otherwise exposed, and no party ids appear:
   * a bearer token should not become a way to enumerate the platform's
   * customers.
   */
  @Get('pay/:token')
  @Public()
  async resolve(@Param('token') token: string) {
    const invoice = await this.repo.findByToken(token);
    if (!invoice) throw new NotFoundException('this payment link is not valid, or the invoice has been paid or voided');
    return {
      // The id is what a signed-in payer pays by. Safe to hand to the token
      // holder: it grants nothing the token doesn't, and paying needs a login.
      id: invoice.id,
      kind: invoice.kind,
      expiresAt: invoice.expiresAt?.toISOString() ?? null,
      number: invoice.number,
      amount: toMoney(invoice.amount, invoice.currency),
      description: invoice.description,
      dueDate: invoice.dueDate?.toISOString().slice(0, 10) ?? null,
      lineItems: invoice.lineItems,
      payerName: invoice.payerName,
      merchantName: invoice.merchantName,
      acceptedCurrencies: invoice.acceptedCurrencies,
    };
  }

  /**
   * Paying an invoice you are logged in for.
   *
   * It creates a TRANSFER intent to the issuer rather than a DEPOSIT, because
   * the money is already inside the platform: the payer's wallet debits and
   * the issuer's credits, in one journal transaction stamped with the
   * invoice's intent id.
   *
   * Cross-currency (slice 4a): the invoice is fixed in the issuer's currency,
   * so a payer paying from another one supplies a TO-side quote minted for
   * the invoice amount — `quoteId` names it and `sourceAmount` is its pinned
   * from_amount. The ledger enforces the pin; after settlement the payee
   * credit is checked against the invoice amount and a shortfall fails
   * loudly. A USD-X source into USD needs neither (the redemption is 1:1).
   * The quote is the payer's explicit "convert and pay": without one, a source
   * wallet in another currency is refused.
   *
   * Alternative currency: `priceLockId` (from POST /invoices/:id/price-lock)
   * pays the lock's amount in the lock's currency from a wallet in that
   * currency, and the issuer is credited in that currency — direct, no quote.
   */
  @Post(':id/pay')
  async pay(
    @CurrentUser() partyId: string,
    @IdempotencyKey() idempotencyKey: string,
    @Param('id') id: string,
    @Body() body: { beneficiaryId?: string; sourceWalletId?: string; sourceAmount?: string; quoteId?: string; priceLockId?: string },
    @AuditContext() audit: AuditRequest = {},
  ) {
    const invoice = await this.repo.find(id);
    if (!invoice || invoice.status !== 'OPEN' || isExpired(invoice)) throw new NotFoundException('no such open invoice');

    let amount = invoice.amount;
    let currency = invoice.currency;
    if (body?.priceLockId) {
      if (body.quoteId) throw new BadRequestException('a price-lock and a conversion quote are alternatives; send one');
      const lock = await this.repo.findLock(body.priceLockId);
      if (!lock || lock.invoiceId !== invoice.id || lock.partyId !== partyId || lock.usedAt) {
        throw new PlatformException(HttpStatus.UNPROCESSABLE_ENTITY, 'PRICE_LOCK_INVALID', 'no such unused price-lock for this invoice');
      }
      if (lock.expiresAt.getTime() <= Date.now()) {
        throw new PlatformException(HttpStatus.UNPROCESSABLE_ENTITY, 'PRICE_LOCK_EXPIRED', 'the price-lock has expired; lock a fresh price');
      }
      amount = lock.amount;
      currency = lock.currency;
    }

    // An invoice or request is credited to its issuer's wallet in the paid
    // currency (created if they hold none yet). A charge resolves through its
    // merchant's accepted-currency wallets instead, and an explicit
    // beneficiary keeps its own resolution.
    const payeeWalletId =
      invoice.merchantId || body?.beneficiaryId ? undefined : (await this.ledger.ensureWallet(invoice.issuerPartyId, currency)).id;

    const intent = await this.intents.create({
      partyId,
      direction: 'TRANSFER',
      amount,
      currency,
      // Converting is the payer's explicit choice, signalled by the quote.
      convertTo: body?.quoteId ? currency : undefined,
      payeeWalletId,
      priceLockId: body?.priceLockId,
      invoiceId: invoice.id,
      beneficiaryId: body?.beneficiaryId,
      // A charge is paid to its merchant, so it lands in the merchant's
      // settlement wallet and shows in merchant history; the invoice number
      // is the bill reference.
      merchantId: invoice.merchantId ?? undefined,
      billReference: invoice.merchantId ? invoice.number : undefined,
      description: `${{ INVOICE: 'Invoice', REQUEST: 'Request', CHARGE: 'Charge' }[invoice.kind]} ${invoice.number}`,
      idempotencyKey,
      sourceWalletId: body?.sourceWalletId,
      sourceAmount: body?.sourceAmount,
      quoteId: body?.quoteId,
      audit,
    });

    if (intent.rail === 'internal' && intent.status === 'PROCESSING') {
      await this.settlement.settle(intent, intent.amount, partyId, audit);
    }
    return renderIntent((await this.intentsRepo.find(intent.id))!);
  }

  /**
   * Prices an OPEN invoice in one of its accepted alternative currencies.
   *
   * This is pricing, not conversion: the payable amount is the invoice amount
   * at pricing's reference rate, fixed for LOCK_TTL_SECONDS, and the payer
   * then pays the issuer in that currency directly. No FX trade happens and
   * no spread is charged. The amount is rounded UP at the currency's decimals
   * so the issuer is never short by the rounding.
   */
  @Post(':id/price-lock')
  async priceLock(@CurrentUser() partyId: string, @Param('id') id: string, @Body() body: { currency: string }) {
    const invoice = await this.repo.find(id);
    if (!invoice || invoice.status !== 'OPEN' || isExpired(invoice)) throw new NotFoundException('no such open invoice');
    const currency = String(body?.currency ?? '').toUpperCase();
    if (!invoice.acceptedCurrencies.includes(currency)) {
      throw new PlatformException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'CURRENCY_NOT_ACCEPTED',
        `this invoice accepts ${[invoice.currency, ...invoice.acceptedCurrencies].join(', ')}`,
      );
    }
    const rate = await this.pricing.rate(invoice.currency, currency);
    const amount = convertRoundUp(invoice.amount, invoice.currency, rate, currency);
    const lock = await this.repo.createLock({ invoiceId: invoice.id, partyId, currency, amount, rate, ttlSeconds: LOCK_TTL_SECONDS });
    return { id: lock.id, invoiceId: lock.invoiceId, amount: toMoney(lock.amount, lock.currency), rate: lock.rate, expiresAt: lock.expiresAt.toISOString() };
  }

  private render(invoice: Invoice, viewerPartyId: string) {
    return {
      id: invoice.id,
      number: invoice.number,
      amount: toMoney(invoice.amount, invoice.currency),
      kind: invoice.kind,
      status: invoice.status === 'OPEN' && isExpired(invoice) ? 'EXPIRED' : invoice.status,
      expiresAt: invoice.expiresAt?.toISOString() ?? null,
      dueDate: invoice.dueDate?.toISOString().slice(0, 10) ?? null,
      description: invoice.description,
      lineItems: invoice.lineItems,
      payerName: invoice.payerName,
      payerEmail: invoice.payerEmail,
      acceptedCurrencies: invoice.acceptedCurrencies,
      // The link is only ever shown to the issuer. Returning it to a payer
      // would be harmless (they can already pay) but returning it to anyone
      // else would turn a list endpoint into a token leak.
      payLink: invoice.issuerPartyId === viewerPartyId && invoice.payToken ? this.payLink(invoice) : null,
      paidAt: invoice.paidAt?.toISOString() ?? null,
      createdAt: invoice.createdAt.toISOString(),
    };
  }

  private payLink(invoice: Invoice): string {
    const base = this.config.get<string>('PUBLIC_APP_URL', { infer: true }) ?? 'http://localhost:5173';
    return `${base.replace(/\/$/, '')}/pay/${invoice.payToken}`;
  }
}
