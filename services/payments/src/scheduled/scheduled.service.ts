import { Injectable, Logger } from '@nestjs/common';
import { AuditRequest } from '@damp/nest-platform';
import { BanksRepository } from '../banks/banks.repository';
import { DbService } from '../db/db.service';
import { IntentsRepository } from '../intents/intents.repository';
import { IntentsService } from '../intents/intents.service';
import { SettlementService } from '../intents/settlement.service';
import { MerchantsRepository } from '../merchants/merchants.repository';
import { OutboxRelay } from '../outbox/outbox.relay';
import { OutboxRepository } from '../outbox/outbox.repository';
import { ScheduledPayment, ScheduledRepository } from './scheduled.repository';

/** Tries per occurrence before it is recorded FAILED and the schedule moves on. */
export const MAX_ATTEMPTS = 3;
const RETRY_MINUTES = 15;

/**
 * Runs one occurrence of a schedule.
 *
 * Exactly-once rests on two things: the poller's lease hands a due row to one
 * worker, and the intent key `sched:<id>:<occurrence>` makes a crashed run's
 * re-run return the same intent instead of paying twice. The run row is
 * written in the same transaction that advances the schedule, so "occurrence
 * n is done" and "next run is n+1" cannot disagree.
 */
@Injectable()
export class ScheduledService {
  private readonly logger = new Logger(ScheduledService.name);

  constructor(
    private readonly repo: ScheduledRepository,
    private readonly intents: IntentsService,
    private readonly intentsRepo: IntentsRepository,
    private readonly banks: BanksRepository,
    private readonly settlement: SettlementService,
    private readonly db: DbService,
    private readonly outbox: OutboxRepository,
    private readonly relay: OutboxRelay,
    private readonly merchants: MerchantsRepository,
  ) {}

  async run(s: ScheduledPayment): Promise<void> {
    const occurrence = s.runsDone + 1;
    try {
      const intentId = await this.pay(s, occurrence);
      await this.db.transaction(async (q) => {
        await this.repo.insertRun(q, s.id, occurrence, intentId, 'SUCCEEDED');
        await this.repo.advance(q, s.id);
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.warn(`scheduled payment ${s.id} occurrence ${occurrence} failed (attempt ${s.attempt + 1}): ${message}`);
      if (s.attempt + 1 < MAX_ATTEMPTS) {
        await this.repo.retryLater(s.id, s.attempt + 1, (s.attempt + 1) * RETRY_MINUTES);
        return;
      }
      await this.db.transaction(async (q) => {
        await this.repo.insertRun(q, s.id, occurrence, null, 'FAILED', message);
        await this.repo.advance(q, s.id);
        await this.outbox.enqueue(q, {
          event: 'scheduled_payment.failed',
          partyId: s.partyId,
          payload: {
            partyId: s.partyId,
            scheduleId: s.id,
            amount: s.amount,
            currency: s.currency,
            reason: message.slice(0, 200),
          },
        });
      });
      this.relay.kick();
    }
  }

  /** Creates and, for an internal transfer, settles the occurrence's intent. */
  private async pay(s: ScheduledPayment, occurrence: number): Promise<string> {
    const audit: AuditRequest = { requestId: `sched:${s.id}:${occurrence}` };
    let payee: { beneficiaryId: string } | { merchantId: string; billReference: string };
    let toWallet: boolean;
    if (s.merchantId) {
      // Looked up unfiltered: create() below refuses a merchant that has
      // stopped being APPROVED, which fails the occurrence with that reason.
      const merchant = await this.merchants.find(s.merchantId);
      if (!merchant) throw new Error('the merchant no longer exists');
      payee = { merchantId: s.merchantId, billReference: s.billReference! };
      toWallet = merchant.settlementKind === 'WALLET';
    } else {
      const beneficiary = await this.banks.findBeneficiary(s.beneficiaryId!);
      if (!beneficiary) throw new Error('the payee no longer exists');
      payee = { beneficiaryId: s.beneficiaryId! };
      toWallet = beneficiary.kind === 'WALLET';
    }

    // Same rule as the portal's SendMoneyPage: in-platform payees are
    // TRANSFERs, everything that leaves the platform is a WITHDRAWAL.
    const intent = await this.intents.create({
      partyId: s.partyId,
      direction: toWallet ? 'TRANSFER' : 'WITHDRAWAL',
      ...payee,
      amount: s.amount,
      currency: s.currency,
      sourceWalletId: s.sourceWalletId ?? undefined,
      description: s.description,
      // A retry after a definite failure needs a fresh intent (the failed one
      // is terminal under the old key); attempt only moves after a failure,
      // so a crash-and-rerun still lands on the same key.
      idempotencyKey: `sched:${s.id}:${occurrence}${s.attempt ? `:${s.attempt}` : ''}`,
      audit,
    });
    if (intent.rail === 'internal' && intent.status === 'PROCESSING') {
      await this.settlement.settle(intent, intent.amount, s.partyId, audit);
    }
    // settle() records a ledger rejection on the intent rather than throwing;
    // that must not read as a paid occurrence.
    const final = (await this.intentsRepo.find(intent.id))!;
    if (final.status === 'FAILED' || final.status === 'CANCELLED') {
      throw new Error(final.failureReason || `payment ${final.status.toLowerCase()}`);
    }
    return final.id;
  }
}
