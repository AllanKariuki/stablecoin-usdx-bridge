import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LoansService } from './loans.service';

/**
 * Sweeps for overdue installments and defaults. Same shape as
 * ConversionPoller, minus the claim lease: each sweep's UPDATE ... RETURNING
 * is its own claim (see LoansRepository.markOverdue), so every payments
 * replica can run one.
 *
 * shortcut: no auto-debit of due installments from the borrower's wallet;
 * borrowers repay by hand. Add one here once the scheduled-payment runner can
 * target a loan.
 */
@Injectable()
export class LoansPoller implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LoansPoller.name);
  private readonly intervalSeconds: number;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly loans: LoansService,
    config: ConfigService,
  ) {
    this.intervalSeconds = Number(config.get('LOAN_POLL_SECONDS', { infer: true }) ?? 300);
  }

  onModuleInit(): void {
    this.timer = setInterval(() => this.kick(), this.intervalSeconds * 1000);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Runs a sweep soon. Never throws, never blocks the caller. */
  kick(): void {
    void this.loans.sweep().catch((err) => this.logger.error(`loan sweep failed: ${err instanceof Error ? err.message : String(err)}`));
  }
}
