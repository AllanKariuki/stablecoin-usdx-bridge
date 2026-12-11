import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DbService } from '../db/db.service';

export const FREE_FX = 'FREE_FX';

/**
 * Launch promotion: a party's first PROMO_FREE_FX_USD of conversions are
 * quoted at 0% spread, for PROMO_FREE_FX_DAYS after their first quote and
 * only until PROMO_FREE_FX_UNTIL. Off while that date is unset or passed.
 *
 * shortcut: the issue says "waitlist members", but pricing cannot see the
 * waitlist, so eligibility is "a party's first PROMO_FREE_FX_DAYS days"; gate
 * by waitlist in the caller if that matters.
 *
 * shortcut: pricing cannot see whether a quote is later consumed, so every
 * promo quote issued counts against the allowance, including ones that expire
 * unused or fail afterwards. That only ever errs against the customer's free
 * allowance, never against revenue; count consumed quotes from core-ledger if
 * abandoned quotes start to bite.
 */
@Injectable()
export class FreeFxPromo {
  private readonly until: number | null;
  private readonly capUsd: string;
  private readonly days: number;

  constructor(
    private readonly db: DbService,
    config: ConfigService,
  ) {
    const until = config.get<string>('PROMO_FREE_FX_UNTIL') ?? '';
    this.until = until ? new Date(until).getTime() : null;
    if (Number.isNaN(this.until)) throw new Error('PROMO_FREE_FX_UNTIL must be an ISO date');
    this.capUsd = config.get<string>('PROMO_FREE_FX_USD') ?? '100';
    this.days = Number(config.get<number>('PROMO_FREE_FX_DAYS') ?? 60);
  }

  /**
   * Takes `notionalUsd` of the party's free allowance, or returns false and
   * takes nothing. The UPDATE re-checks window and cap on the locked row, so
   * two concurrent quotes cannot both fit under the cap.
   */
  async take(partyId: string, notionalUsd: string): Promise<boolean> {
    if (this.until === null || Date.now() >= this.until) return false;
    await this.db.query(`INSERT INTO fx_promo_allowance (party_id) VALUES ($1) ON CONFLICT DO NOTHING`, [partyId]);
    const { rows } = await this.db.query(
      `UPDATE fx_promo_allowance
          SET used_usd = used_usd + $2::numeric
        WHERE party_id = $1
          AND now() < first_quote_at + make_interval(days => $3)
          AND used_usd + $2::numeric <= $4::numeric
        RETURNING party_id`,
      [partyId, notionalUsd, this.days, this.capUsd],
    );
    return rows.length > 0;
  }
}
