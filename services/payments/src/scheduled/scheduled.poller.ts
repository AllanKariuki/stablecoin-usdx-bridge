import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ScheduledPayment, ScheduledRepository } from './scheduled.repository';
import { ScheduledService } from './scheduled.service';

/** How long a claimed schedule is hidden from other pollers while one works it. */
const LEASE_SECONDS = 60;
const BATCH_SIZE = 20;

/**
 * Runs due scheduled payments: claims them on a lease (FOR UPDATE SKIP
 * LOCKED, so every payments replica can run one) and hands each to
 * ScheduledService. Same shape as ConversionPoller.
 */
@Injectable()
export class ScheduledPoller implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ScheduledPoller.name);
  private readonly intervalSeconds: number;
  private timer: NodeJS.Timeout | null = null;

  /** One drain at a time per process; a kick during a drain asks for another pass. */
  private draining: Promise<void> | null = null;
  private again = false;

  constructor(
    private readonly repo: ScheduledRepository,
    private readonly service: ScheduledService,
    config: ConfigService,
  ) {
    this.intervalSeconds = Number(config.get('SCHEDULE_POLL_SECONDS', { infer: true }) ?? 30);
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
      this.logger.error(`scheduled payment poll failed: ${err instanceof Error ? err.message : String(err)}`),
    );
  }

  /** Works every due schedule. Resolves once this process has no drain running. */
  async drain(): Promise<void> {
    if (this.draining) {
      this.again = true;
      return this.draining;
    }
    this.draining = (async () => {
      try {
        do {
          this.again = false;
          let batch: ScheduledPayment[];
          do {
            batch = await this.repo.claimDue(BATCH_SIZE, LEASE_SECONDS);
            for (const s of batch) await this.run(s);
          } while (batch.length === BATCH_SIZE);
        } while (this.again);
      } finally {
        this.draining = null;
      }
    })();
    return this.draining;
  }

  private async run(s: ScheduledPayment): Promise<void> {
    try {
      await this.service.run(s);
    } catch (err) {
      // Bookkeeping failed (db down): the lease expires and the row is due again.
      this.logger.error(`scheduled payment ${s.id} failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
