import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CoreLedgerClient, LedgerError } from '../core-ledger/core-ledger.client';
import { DbService } from '../db/db.service';
import { MerchantFeeConfig, merchantFee, merchantFeeConfig } from '../merchants/merchant-fee';
import { MerchantsRepository } from '../merchants/merchants.repository';
import { toScaled, decimalsFor } from '../money/money';
import { OutboxRelay } from '../outbox/outbox.relay';
import { OutboxRepository } from '../outbox/outbox.repository';
import { PricingClient } from '../pricing/pricing.client';
import { IntentsRepository } from './intents.repository';

const BATCH_SIZE = 50;

/**
 * Charges the merchant fee on settled receipts into a WALLET merchant's wallet.
 *
 * It is a pass over "settled, fee not yet decided" rather than a step inside
 * settlement on purpose: a payment that has settled must stay settled whatever
 * happens to its fee, so SettlementService only kicks this poller after its
 * own transaction commits, and anything this misses (the ledger down, the
 * process dying mid-call) is simply picked up by the next pass. The ledger
 * idempotency key `merchant-fee:<intentId>` makes a re-run a replay.
 *
 * Same shape as PromisePoller: every replica may run one; the row lock
 * (FOR UPDATE SKIP LOCKED) keeps two from charging the same receipt, and the
 * ledger call happens inside the transaction so a failure rolls the decision
 * back for the next pass.
 *
 * A fee the ledger refuses (the merchant already withdrew the money, the
 * wallet is frozen) is recorded as failed, announced to operators, and not
 * retried: it would be refused identically forever.
 */
@Injectable()
export class MerchantFeePoller implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MerchantFeePoller.name);
  private readonly intervalSeconds: number;
  private readonly feeConfig: MerchantFeeConfig;
  private timer: NodeJS.Timeout | null = null;

  /** One drain at a time per process; a kick during a drain asks for another pass. */
  private draining: Promise<void> | null = null;
  private again = false;

  constructor(
    private readonly intents: IntentsRepository,
    private readonly merchants: MerchantsRepository,
    private readonly ledger: CoreLedgerClient,
    private readonly pricing: PricingClient,
    private readonly db: DbService,
    private readonly outbox: OutboxRepository,
    private readonly relay: OutboxRelay,
    config: ConfigService,
  ) {
    this.intervalSeconds = Number(config.get('MERCHANT_FEE_POLL_SECONDS', { infer: true }) ?? 60);
    this.feeConfig = merchantFeeConfig(config);
  }

  onModuleInit(): void {
    this.timer = setInterval(() => this.kick(), this.intervalSeconds * 1000);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Asks for a pass soon. Never throws, never blocks the caller. */
  kick(): void {
    void this.drain().catch((err) => this.logger.error(`merchant fee poll failed: ${err instanceof Error ? err.message : String(err)}`));
  }

  /** Works every pending receipt. Resolves once this process has no drain running, so tests can await the end state. */
  async drain(): Promise<void> {
    if (this.draining) {
      this.again = true;
      return this.draining;
    }
    this.draining = (async () => {
      try {
        do {
          this.again = false;
          for (const id of await this.intents.feePending(BATCH_SIZE)) await this.guard(id);
        } while (this.again);
      } finally {
        this.draining = null;
      }
    })();
    return this.draining;
  }

  /** One receipt's failure (ledger unreachable) must not stop the rest; its row stays pending for the next pass. */
  private async guard(id: string): Promise<void> {
    try {
      await this.charge(id);
    } catch (err) {
      this.logger.error(`merchant fee for ${id} failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  private async charge(id: string): Promise<void> {
    let failed = false;
    await this.db.transaction(async (q) => {
      const intent = await this.intents.lockFeePending(q, id);
      if (!intent) return;
      const merchant = await this.merchants.find(intent.merchantId!, q);
      const walletId = (intent.metadata as { payeeWalletId?: string }).payeeWalletId;
      if (!merchant?.partyId || !walletId) {
        // Not a receipt into a company's wallet after all; decide it free so it leaves the queue.
        await this.intents.recordMerchantFee(q, intent.id, '0', 0);
        return;
      }

      const { fee, bps, reason } = merchantFee({
        amount: intent.amount,
        currency: intent.currency,
        tier: merchant.feeTier,
        // A founding period is judged at settlement, not whenever a retry happens to run.
        foundingUntil: merchant.foundingUntil,
        now: intent.settledAt ?? new Date(),
        kesRate: await this.kesRate(intent.currency),
        config: this.feeConfig,
      });
      if (reason === 'RATE_UNAVAILABLE') {
        // shortcut: a receipt whose reference rate is down is recorded as free for good; revisit
        // (leave it pending and retry) if pricing outages ever cost real fee income.
        this.logger.warn(`no ${intent.currency}/KES reference rate for ${intent.id}; charging no merchant fee`);
      }
      if (toScaled(fee, decimalsFor(intent.currency)) > 0n) {
        try {
          await this.ledger.postProductMovement({
            product: 'MERCHANT_FEE',
            walletId,
            amount: fee,
            reference: intent.id,
            idempotencyKey: `merchant-fee:${intent.id}`,
            // The ledger checks the wallet belongs to this party.
            actor: merchant.partyId,
          });
        } catch (err) {
          if (!(err instanceof LedgerError && err.terminal)) throw err;
          const why = `${err.code || err.status}: ${err.body.slice(0, 300)}`;
          await this.intents.recordMerchantFeeFailure(q, intent.id, why);
          await this.outbox.enqueue(q, {
            event: 'merchant.fee_failed',
            partyId: '',
            payload: { intentId: intent.id, merchantId: merchant.id, amount: fee, currency: intent.currency, reason: why },
          });
          this.logger.error(`core-ledger refused the ${fee} ${intent.currency} merchant fee for ${intent.id}: ${why}`);
          failed = true;
          return;
        }
      }
      await this.intents.recordMerchantFee(q, intent.id, fee, bps);
    });
    if (failed) this.relay.kick();
  }

  /** KES per unit of `currency`; null for KES (no rate needed) and when pricing cannot say. */
  private async kesRate(currency: string): Promise<string | null> {
    if (currency === 'KES') return null;
    try {
      return await this.pricing.rate(currency, 'KES');
    } catch {
      return null;
    }
  }
}
