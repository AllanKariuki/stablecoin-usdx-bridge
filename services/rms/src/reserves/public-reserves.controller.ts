import { Controller, Get } from '@nestjs/common';
import { Public } from '@damp/nest-platform';
import { CoreLedgerClient } from '../core-ledger/core-ledger.client';
import { DbService } from '../db/db.service';
import { toMoney } from '../money/money';

const CACHE_MS = 60_000;

/**
 * "See the dollars": what anyone may read without an account. It reaches
 * rms directly (the gateway has no rule for it), so it exposes only the
 * latest PUBLISHED attestation per currency and the reconciliation verdict.
 *
 * With any reconciliation break open it publishes no balances at all —
 * founder/ops.md: never publish with an open break.
 */
@Controller('public')
export class PublicReservesController {
  // shortcut: per-replica cache, so replicas may differ for up to 60 s; move to a shared cache if that matters.
  private cached: { at: number; body: unknown } | null = null;

  constructor(
    private readonly ledger: CoreLedgerClient,
    private readonly db: DbService,
  ) {}

  @Get('reserves')
  @Public()
  async reserves() {
    if (this.cached && Date.now() - this.cached.at < CACHE_MS) return this.cached.body;
    const body = await this.build();
    this.cached = { at: Date.now(), body };
    return body;
  }

  private async build() {
    const status = await this.ledger.reserveStatus();
    const asOf = new Date().toISOString();
    if (status.open_breaks.length > 0) {
      return {
        status: 'UNDER_REVIEW',
        asOf,
        message: 'We are checking our reserves against the bank. Figures will return once the check is complete.',
      };
    }

    const { rows } = await this.db.query<{ currency: string; backing: string; as_of: Date }>(
      `SELECT DISTINCT ON (currency) currency, backing, as_of
         FROM attestations WHERE status = 'PUBLISHED'
        ORDER BY currency, as_of DESC`,
    );
    return {
      status: 'OK',
      asOf,
      currencies: rows.map((r) => ({
        currency: r.currency,
        reserve: toMoney(r.backing, r.currency),
        asOf: r.as_of.toISOString(),
        reconciliation: status.last_run?.status ?? 'NEVER_RUN',
        healthy: status.last_run !== null,
      })),
    };
  }
}
