import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CoreLedgerClient } from '../core-ledger/core-ledger.client';
import { DbService } from '../db/db.service';
import { decimalsFor, toMoney, toScaled } from '../money/money';
import { OutboxRelay } from '../outbox/outbox.relay';
import { OutboxRepository } from '../outbox/outbox.repository';
import { IntentsRepository, PaymentIntent } from './intents.repository';
import { PromiseRepository } from './promise.repository';

/** Ops hear about a withdrawal this long before the promise pays out, while there is still time to chase the rail. */
const ALERT_MINUTES = 20;
const BATCH_SIZE = 50;

/**
 * The withdrawal promise: an M-Pesa withdrawal that has not arrived within
 * PROMISE_MINUTES gets its DAMP fee back plus PROMISE_CREDIT_KES (founder/offer.md).
 *
 * Same shape as ConversionPoller. Every payments replica may run one: the
 * promise row's primary key and a row lock make the alert and the payout
 * happen once per intent, and the ledger idempotency keys make a retried
 * payout a replay, so a pass that dies half way is simply re-run.
 *
 * An intent that settles after its payout keeps the payout: the promise was
 * broken, and clawing money back from a customer for the rail's lateness
 * would be worse than the cost.
 *
 * shortcut: the fee refund for a payout made before the withdrawal settled
 * waits for settlement (the ledger charges the fee only then) and is not
 * announced separately; the receipt shows it. Announce it if support gets asked.
 */
@Injectable()
export class PromisePoller implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PromisePoller.name);
  private readonly intervalSeconds: number;
  private readonly minutes: number;
  private readonly creditKes: string;
  private timer: NodeJS.Timeout | null = null;

  /** One drain at a time per process; a kick during a drain asks for another pass. */
  private draining: Promise<void> | null = null;
  private again = false;

  constructor(
    private readonly intents: IntentsRepository,
    private readonly promises: PromiseRepository,
    private readonly ledger: CoreLedgerClient,
    private readonly db: DbService,
    private readonly outbox: OutboxRepository,
    private readonly relay: OutboxRelay,
    config: ConfigService,
  ) {
    this.intervalSeconds = Number(config.get('PROMISE_POLL_SECONDS', { infer: true }) ?? 60);
    this.minutes = Number(config.get('PROMISE_MINUTES', { infer: true }) ?? 30);
    // Normalised to the wallet's scale so the ledger's decimal parser sees '100.00'.
    this.creditKes = toMoney(String(config.get('PROMISE_CREDIT_KES', { infer: true }) ?? '100'), 'KES').amount;
  }

  onModuleInit(): void {
    this.timer = setInterval(() => this.kick(), this.intervalSeconds * 1000);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Asks for a drain soon. Never throws, never blocks the caller. */
  kick(): void {
    void this.drain().catch((err) =>
      this.logger.error(`withdrawal promise poll failed: ${err instanceof Error ? err.message : String(err)}`),
    );
  }

  /** Works every due withdrawal. Resolves once this process has no drain running, so tests can await the end state. */
  async drain(): Promise<void> {
    if (this.draining) {
      this.again = true;
      return this.draining;
    }
    this.draining = (async () => {
      try {
        do {
          this.again = false;
          for (const id of await this.promises.unflagged(ALERT_MINUTES, BATCH_SIZE)) await this.guard('alert', id, () => this.alert(id));
          for (const id of await this.promises.due(this.minutes, BATCH_SIZE)) await this.guard('payout', id, () => this.pay(id));
          for (const id of await this.promises.awaitingFee(BATCH_SIZE)) await this.guard('fee refund', id, () => this.refundFee(id));
        } while (this.again);
      } finally {
        this.draining = null;
      }
    })();
    return this.draining;
  }

  /** One intent's failure (ledger unreachable) must not stop the rest; its row stays unpaid for the next pass. */
  private async guard(what: string, id: string, fn: () => Promise<void>): Promise<void> {
    try {
      await fn();
    } catch (err) {
      this.logger.error(`withdrawal promise ${what} for ${id} failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  private async alert(id: string): Promise<void> {
    const intent = await this.intents.find(id);
    if (!intent) return;
    const first = await this.db.transaction(async (q) => {
      if (!(await this.promises.flag(q, intent.id, intent.partyId))) return false;
      // An empty partyId is an operator broadcast: notifications fans it out to everyone watching.
      await this.outbox.enqueue(q, {
        event: 'withdrawal.late',
        partyId: '',
        payload: { intentId: intent.id, partyId: intent.partyId, amount: intent.amount, currency: intent.currency, railRef: intent.railRef, status: intent.status },
      });
      return true;
    });
    if (!first) return;
    this.logger.warn(`withdrawal ${intent.id} (${intent.amount} ${intent.currency}, ${intent.status}) is past ${ALERT_MINUTES} minutes`);
    this.relay.kick();
  }

  private async pay(id: string): Promise<void> {
    const intent = await this.intents.find(id);
    if (!intent) return;

    // The ledger call happens inside the transaction on purpose: the row lock
    // is what stops a second poller paying while the first is mid-call, and a
    // ledger failure rolls the claim back so the next pass retries.
    const paid = await this.db.transaction(async (q) => {
      const promise = await this.promises.claim(q, intent.id, intent.partyId);
      if (promise.paidAt || promise.skippedReason) return false;

      if (!(await this.promises.reservePayout(q, intent.id, this.creditKes))) {
        await this.promises.markSkipped(q, intent.id, 'a promise payout was already made to this customer today');
        return false;
      }

      const wallet = await this.ledger.ensureWallet(intent.partyId, 'KES');
      const tx = await this.ledger.postProductMovement({
        product: 'PROMO_CREDIT',
        walletId: wallet.id,
        amount: this.creditKes,
        reference: intent.id,
        idempotencyKey: `promise:${intent.id}`,
        actor: intent.partyId,
      });
      const feeRefund = await this.refundFeeOf(intent);
      await this.promises.recordPayout(q, intent.id, tx.id, feeRefund);
      await this.outbox.enqueue(q, {
        event: 'withdrawal.promise_paid',
        partyId: intent.partyId,
        payload: { partyId: intent.partyId, intentId: intent.id, amount: this.creditKes, currency: 'KES', minutes: this.minutes },
      });
      return true;
    });
    if (!paid) return;
    this.logger.log(`withdrawal ${intent.id} missed its ${this.minutes}-minute promise; credited ${this.creditKes} KES to ${intent.partyId}`);
    this.relay.kick();
  }

  /** Refunds the fee of a paid promise whose withdrawal has since settled (or died, in which case there is none). */
  private async refundFee(id: string): Promise<void> {
    const intent = await this.intents.find(id);
    if (!intent) return;
    await this.db.transaction(async (q) => {
      if (!(await this.promises.lockAwaitingFee(q, intent.id))) return;
      await this.promises.setFeeRefund(q, intent.id, (await this.refundFeeOf(intent)) ?? '0');
    });
  }

  /**
   * Returns the fee refunded for this withdrawal as a decimal string, '0' if
   * it charged none, or null while it is still in flight and the fee is
   * unknown. Idempotent: the key is the intent's.
   */
  private async refundFeeOf(intent: PaymentIntent): Promise<string | null> {
    if (intent.status !== 'SETTLED') return intent.status === 'FAILED' || intent.status === 'CANCELLED' ? '0' : null;
    const fee = intent.withdrawalFee ?? '0';
    if (toScaled(fee, decimalsFor(intent.currency)) === 0n) return '0';
    await this.ledger.postProductMovement({
      product: 'PROMO_CREDIT',
      walletId: intent.walletId,
      amount: fee,
      reference: intent.id,
      idempotencyKey: `promise-fee:${intent.id}`,
      actor: intent.partyId,
    });
    return fee;
  }
}
