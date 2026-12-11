import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { PlatformException, Queryable, enqueueAuditEvent } from '@damp/nest-platform';
import { randomUUID } from 'node:crypto';
import { AUDIT, SERVICE } from '../audit/audit-actions';
import { CoreLedgerClient, LedgerError } from '../core-ledger/core-ledger.client';
import { DbService } from '../db/db.service';
import { decimalsFor, formatRate, fromScaled, isQuotable, parseRate, RATE_SCALE, toScaled } from '../money/rate';
import { QuotesService } from '../quotes/quotes.service';
import { Aggregator, PricingRateError } from '../rates/aggregator';
import { Order, OrdersRepository, OrderType, Settlement } from './orders.repository';

/** A hold the ledger never confirmed is given up on after this long. */
const PENDING_HOLD_TIMEOUT_MS = 5 * 60 * 1000;

export interface PlaceOrderInput {
  fromWalletId: string;
  toWalletId: string;
  fromCurrency: string;
  toCurrency: string;
  amount: string;
  type: string;
  triggerRate: string;
  expiresAt?: string | null;
}

/**
 * Limit and stop orders: a standing instruction to convert `amount` once the
 * executable rate crosses `triggerRate`.
 *
 * Funds are reserved up front as a core-ledger hold, so an OPEN order is one
 * the party can afford and the fill is a conversion straight out of the hold
 * (no balance race at fill time). The executor (orders.executor.ts) calls
 * work() on claimed rows; cancel() and work() are kept from racing by the
 * row lock plus the executor's lease.
 *
 * A LIMIT order fills when the quote's effective rate (after spread) is at
 * least the trigger, a STOP order when it is at most the trigger. The check
 * is against the quote actually minted, never the mid alone, so a fill can
 * never violate the party's price; a quote that misses simply lapses.
 *
 * The wallets' currencies come from the caller (bff does not resolve them
 * for this route and pricing may not read wallets); the ledger checks the
 * from wallet's owner and currency at hold time, and a wrong to-wallet is
 * refused by the conversion at fill time, releasing the hold.
 */
@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly orders: OrdersRepository,
    private readonly ledger: CoreLedgerClient,
    private readonly quotes: QuotesService,
    private readonly aggregator: Aggregator,
    private readonly db: DbService,
  ) {}

  async place(partyId: string, input: PlaceOrderInput, clientKey?: string): Promise<Order> {
    const from = input.fromCurrency.toUpperCase();
    const to = input.toCurrency.toUpperCase();
    const type = input.type.toUpperCase();
    // USD-X is not quotable, so this also refuses it: the ledger never does FX on it.
    if (!isQuotable(from) || !isQuotable(to)) {
      throw invalid('UNSUPPORTED_PAIR', `${from}/${to} is not a tradable pair`);
    }
    if (from === to) throw invalid('SAME_CURRENCY', `${from} to ${from} is not a conversion`);
    if (type !== 'LIMIT' && type !== 'STOP') throw invalid('INVALID_ORDER_TYPE', 'type must be LIMIT or STOP');

    let amount: string;
    try {
      const scaled = toScaled(input.amount, decimalsFor(from));
      if (scaled <= 0n) throw new Error('must be greater than zero');
      amount = fromScaled(scaled, decimalsFor(from));
    } catch (err) {
      throw invalid('INVALID_AMOUNT', `${input.amount} is not a ${from} amount: ${err instanceof Error ? err.message : 'invalid'}`);
    }
    let trigger: string;
    try {
      const scaled = parseRate(input.triggerRate);
      if (scaled <= 0n) throw new Error('must be greater than zero');
      trigger = formatRate(scaled);
    } catch (err) {
      throw invalid('INVALID_TRIGGER_RATE', `trigger_rate ${input.triggerRate}: ${err instanceof Error ? err.message : 'invalid'}`);
    }
    let expiresAt: string | null = null;
    if (input.expiresAt) {
      const t = new Date(input.expiresAt);
      if (Number.isNaN(t.getTime()) || t.getTime() <= Date.now()) throw invalid('INVALID_EXPIRY', 'expires_at must be a future time');
      expiresAt = t.toISOString();
    }

    // A repeat of the same client key is the same order, not a second hold.
    if (clientKey) {
      const existing = await this.orders.findByClientKey(partyId, clientKey);
      if (existing) return existing;
    }

    let order: Order;
    try {
      order = await this.db.transaction(async (q) => {
        const row = await this.orders.insert(
          {
            id: `ord_${randomUUID()}`,
            partyId,
            fromWalletId: input.fromWalletId,
            toWalletId: input.toWalletId,
            fromCurrency: from,
            toCurrency: to,
            amount,
            type: type as OrderType,
            triggerRate: trigger,
            expiresAt,
            clientKey: clientKey ?? null,
          },
          q,
        );
        await this.audit(q, partyId, AUDIT.orderPlaced, row);
        return row;
      });
    } catch (err) {
      // Lost the race to a concurrent request carrying the same key.
      if (clientKey && (err as { code?: string }).code === '23505') return (await this.orders.findByClientKey(partyId, clientKey))!;
      throw err;
    }

    try {
      return (await this.confirmHold(order)) ?? order;
    } catch (err) {
      if (err instanceof LedgerError && isDefinite(err)) {
        await this.settle(order, { status: 'FAILED', failureReason: err.code });
        throw new PlatformException(err.status, err.code, err.message);
      }
      // Transient: the order stays PENDING_HOLD and the executor retries the
      // hold under the same idempotency key.
      this.logger.warn(`hold for ${order.id} not confirmed yet: ${err instanceof Error ? err.message : String(err)}`);
      return order;
    }
  }

  list(partyId: string, status?: string): Promise<Order[]> {
    return this.orders.list(partyId, status ? status.toUpperCase().split(',') : null);
  }

  async get(partyId: string, id: string): Promise<Order> {
    const order = await this.orders.find(id, partyId);
    if (!order) throw new PlatformException(HttpStatus.NOT_FOUND, 'ORDER_NOT_FOUND', `no order ${id}`);
    return order;
  }

  /**
   * Cancels a live order and releases its hold. The row is locked and the
   * hold released inside the transaction, so a fill (which needs the lease)
   * cannot slip in; a leased row is 409 rather than waited on.
   */
  async cancel(partyId: string, id: string): Promise<Order> {
    return this.db.transaction(async (q) => {
      const order = await this.orders.lock(id, partyId, q);
      if (!order) throw new PlatformException(HttpStatus.NOT_FOUND, 'ORDER_NOT_FOUND', `no order ${id}`);
      if (order.status !== 'OPEN' && order.status !== 'PENDING_HOLD') {
        throw new PlatformException(HttpStatus.CONFLICT, 'ORDER_NOT_CANCELLABLE', `order is ${order.status}`);
      }
      if (order.leaseUntil && new Date(order.leaseUntil) > new Date()) {
        throw new PlatformException(HttpStatus.CONFLICT, 'ORDER_BUSY', 'order is being executed; try again in a moment');
      }
      await this.releaseHold(order);
      const cancelled = (await this.orders.settle(id, { status: 'CANCELLED' }, q))!;
      await this.audit(q, partyId, AUDIT.orderCancelled, cancelled);
      return cancelled;
    });
  }

  /** One executor pass over a claimed order. Never leaves the lease held. */
  async work(order: Order): Promise<void> {
    try {
      if (order.status === 'PENDING_HOLD') return await this.retryHold(order);
      if (order.expiresAt && new Date(order.expiresAt) <= new Date()) {
        await this.releaseHold(order);
        await this.settle(order, { status: 'EXPIRED' });
        return;
      }
      await this.tryFill(order);
    } finally {
      await this.orders.releaseLease(order.id);
    }
  }

  private async retryHold(order: Order): Promise<void> {
    if (Date.now() - new Date(order.createdAt).getTime() > PENDING_HOLD_TIMEOUT_MS) {
      // Replaying the create returns the hold if the ledger made one, so it
      // can be released. If even that fails the order stays for the next pass:
      // failing it now could strand a live hold.
      await this.releaseHold(order);
      await this.settle(order, { status: 'FAILED', failureReason: 'HOLD_NOT_CONFIRMED' });
      return;
    }
    try {
      await this.confirmHold(order);
    } catch (err) {
      if (!(err instanceof LedgerError && isDefinite(err))) throw err;
      await this.settle(order, { status: 'FAILED', failureReason: err.code });
    }
  }

  private async tryFill(order: Order): Promise<void> {
    // core-ledger pins a response to its Idempotency-Key and refuses a
    // different body under it, so the quote is persisted before the convert
    // and every retry rebuilds the identical request from it.
    if (!order.fillQuoteId) {
      const minted = await this.mintFillQuote(order);
      if (!minted) return;
      order = { ...order, ...minted };
    }
    const filled = { filledRate: order.fillQuoteRate!, filledNet: order.fillQuoteNet! };

    let tx: { id: string };
    try {
      tx = await this.ledger.convertFromHold({
        holdId: order.holdId!,
        fromWalletId: order.fromWalletId,
        toWalletId: order.toWalletId,
        amount: order.amount,
        quoteId: order.fillQuoteId!,
        userId: order.partyId,
        key: `order-fill:${order.id}:${order.fillQuoteId}`,
      });
    } catch (err) {
      if (!(err instanceof LedgerError)) throw err;
      if (err.code === 'IDEMPOTENCY_KEY_REUSED') {
        // Cannot happen while the body is rebuilt from the persisted quote: a bug, not a refusal.
        this.logger.error(`order ${order.id}: convert body changed under its key (${err.message})`);
        return;
      }
      if (err.code.startsWith('QUOTE_')) {
        // Not converted: forget the quote so the next pass mints one under a new key.
        await this.orders.clearFillQuote(order.id);
        return;
      }
      // An unknown outcome leaves the order OPEN: the same key and body make the next attempt a replay.
      if (!isDefinite(err)) throw err;
      // The refusal may be a conversion that already happened (hold captured).
      const hold = await this.ledger.getHold({ holdId: order.holdId!, userId: order.partyId });
      if (hold.status === 'CAPTURED') {
        // shortcut: the transaction id of a conversion we only inferred is unknown, so it stays null.
        await this.settle(order, { status: 'FILLED', ...filled }, AUDIT.orderFilled);
        return;
      }
      await this.releaseHold(order);
      await this.settle(order, { status: 'FAILED', failureReason: err.code });
      return;
    }
    await this.settle(order, { status: 'FILLED', ...filled, ledgerTransactionId: tx.id }, AUDIT.orderFilled);
  }

  /** Mints and persists the quote for a fill, or null when the order should not fill now. */
  private async mintFillQuote(order: Order): Promise<Pick<Order, 'fillQuoteId' | 'fillQuoteNet' | 'fillQuoteRate'> | null> {
    const trigger = parseRate(order.triggerRate);
    let mid: bigint;
    try {
      mid = this.aggregator.rateFor(order.fromCurrency, order.toCurrency).rate;
    } catch (err) {
      if (err instanceof PricingRateError) return null; // stale or tripped: no price to act on
      throw err;
    }
    if (!crossed(order.type, mid, trigger)) return null;

    const quote = await this.quotes.create({
      from: order.fromCurrency,
      to: order.toCurrency,
      amount: order.amount,
      partyId: order.partyId,
    });
    const fromDecimals = decimalsFor(order.fromCurrency);
    const toDecimals = decimalsFor(order.toCurrency);
    // The rate the party actually gets, spread included, at RATE_SCALE.
    const effective =
      (toScaled(quote.net, toDecimals) * 10n ** BigInt(fromDecimals + RATE_SCALE)) /
      (toScaled(order.amount, fromDecimals) * 10n ** BigInt(toDecimals));
    if (!crossed(order.type, effective, trigger)) return null; // the quote lapses; try again next pass

    const rate = formatRate(effective);
    await this.orders.setFillQuote(order.id, quote.quote_id, quote.net, rate);
    return { fillQuoteId: quote.quote_id, fillQuoteNet: quote.net, fillQuoteRate: rate };
  }

  /** Reserves the funds; null if the order was settled meanwhile. */
  private async confirmHold(order: Order): Promise<Order | null> {
    const hold = await this.ledger.createHold({
      walletId: order.fromWalletId,
      amount: order.amount,
      reference: order.id,
      userId: order.partyId,
      key: `order-hold:${order.id}`,
    });
    if (hold.currency !== order.fromCurrency) {
      await this.ledger.releaseHold({ holdId: hold.id, userId: order.partyId, key: `order-release:${order.id}` });
      throw new LedgerError(HttpStatus.BAD_REQUEST, 'WALLET_CURRENCY_MISMATCH', `from wallet holds ${hold.currency}, not ${order.fromCurrency}`);
    }
    return this.orders.open(order.id, hold.id);
  }

  /** Releases the order's hold, finding it by replaying the create when the id was never stored. */
  private async releaseHold(order: Order): Promise<void> {
    let holdId = order.holdId;
    if (!holdId) {
      try {
        holdId = (
          await this.ledger.createHold({
            walletId: order.fromWalletId,
            amount: order.amount,
            reference: order.id,
            userId: order.partyId,
            key: `order-hold:${order.id}`,
          })
        ).id;
      } catch (err) {
        if (err instanceof LedgerError && isDefinite(err)) return; // the ledger never held anything
        throw err;
      }
    }
    await this.ledger.releaseHold({ holdId, userId: order.partyId, key: `order-release:${order.id}` });
  }

  private async settle(order: Order, s: Settlement, action?: string): Promise<void> {
    await this.db.transaction(async (q) => {
      const settled = await this.orders.settle(order.id, s, q);
      if (settled && action) await this.audit(q, SERVICE, action, settled);
    });
  }

  private audit(q: Queryable, actor: string, action: string, order: Order) {
    return enqueueAuditEvent(q, {
      actor,
      onBehalfOf: order.partyId,
      action,
      subjectType: 'ORDER',
      subjectId: order.id,
      service: SERVICE,
      afterState: { ...order },
    });
  }
}

/** LIMIT: at least the trigger. STOP: at most the trigger. */
function crossed(type: OrderType, rate: bigint, trigger: bigint): boolean {
  return type === 'LIMIT' ? rate >= trigger : rate <= trigger;
}

/**
 * Whether the ledger refused for good. A 4xx is the caller's to fix, except
 * auth (our own misconfiguration — never burn a customer's order on it),
 * throttling, an expired quote (the next pass mints a fresh one) and a
 * request still in flight.
 */
function isDefinite(err: LedgerError): boolean {
  if (err.status < 400 || err.status >= 500) return false;
  if ([401, 403, 408, 429].includes(err.status)) return false;
  return !['QUOTE_EXPIRED', 'IDEMPOTENT_REQUEST_IN_PROGRESS'].includes(err.code);
}

function invalid(code: string, message: string) {
  return new PlatformException(HttpStatus.UNPROCESSABLE_ENTITY, code, message);
}
