import { Controller, Get } from '@nestjs/common';
import { Public } from '@damp/nest-platform';
import { PromiseRepository, WithdrawalStats } from './promise.repository';

const WINDOW_DAYS = 7;
const CACHE_MS = 60_000;

/**
 * The withdrawal promise's proof, for the portal's public reserves page: how
 * fast M-Pesa withdrawals have really been and how often the promise paid out.
 * Aggregates only, so it is safe without a token; cached because the page is
 * public and the query scans a week of intents.
 */
@Controller('public')
export class WithdrawalStatsController {
  private cached: { at: number; stats: WithdrawalStats } | null = null;

  constructor(private readonly promises: PromiseRepository) {}

  @Get('withdrawal-stats')
  @Public()
  async stats() {
    if (!this.cached || Date.now() - this.cached.at > CACHE_MS) {
      this.cached = { at: Date.now(), stats: await this.promises.stats(WINDOW_DAYS) };
    }
    return { windowDays: WINDOW_DAYS, ...this.cached.stats };
  }
}
