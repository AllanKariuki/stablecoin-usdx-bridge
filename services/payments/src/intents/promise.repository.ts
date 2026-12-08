import { Injectable } from '@nestjs/common';
import { DbService, Queryable } from '../db/db.service';

/**
 * A promise is only ever paid for a withdrawal this recent. Without a floor
 * the first sweep after deploy would pay out on every historical withdrawal
 * that happened to take over 30 minutes.
 */
const LOOKBACK_HOURS = 24;

export interface WithdrawalPromise {
  intentId: string;
  partyId: string;
  flaggedAt: Date;
  paidAt: Date | null;
  creditAmount: string | null;
  feeRefund: string | null;
  skippedReason: string | null;
}

interface PromiseRow {
  intent_id: string;
  party_id: string;
  flagged_at: Date;
  paid_at: Date | null;
  credit_amount: string | null;
  fee_refund: string | null;
  skipped_reason: string | null;
}

export interface WithdrawalStats {
  count: number;
  medianSeconds: number | null;
  promisePayoutShare: number;
}

/** The M-Pesa withdrawals the promise covers. */
const MPESA_WITHDRAWAL = `i.direction = 'WITHDRAWAL' AND i.rail = 'mpesa'`;

@Injectable()
export class PromiseRepository {
  constructor(private readonly db: DbService) {}

  /** Unsettled withdrawals past the alert age that no one has flagged yet. */
  async unflagged(minutes: number, limit: number): Promise<string[]> {
    const { rows } = await this.db.query<{ id: string }>(
      `SELECT i.id FROM payment_intents i
        WHERE ${MPESA_WITHDRAWAL}
          AND i.status NOT IN ('SETTLED', 'FAILED', 'CANCELLED')
          AND i.created_at <= now() - make_interval(mins => $1)
          AND i.created_at > now() - make_interval(hours => $3)
          AND NOT EXISTS (SELECT 1 FROM withdrawal_promises p WHERE p.intent_id = i.id)
        ORDER BY i.created_at LIMIT $2`,
      [minutes, limit, LOOKBACK_HOURS],
    );
    return rows.map((r) => r.id);
  }

  /** Records that an intent was flagged late. True only for the call that created the row. */
  async flag(q: Queryable, intentId: string, partyId: string): Promise<boolean> {
    const { rows } = await q.query(
      `INSERT INTO withdrawal_promises (intent_id, party_id) VALUES ($1, $2)
       ON CONFLICT (intent_id) DO NOTHING RETURNING intent_id`,
      [intentId, partyId],
    );
    return rows.length > 0;
  }

  /**
   * Withdrawals that have taken PROMISE_MINUTES and are owed a decision: still
   * in flight, or settled but over the deadline (the poll missed the window
   * between 30 minutes and the settlement). A failed or cancelled withdrawal
   * never arrives, so it is not a late arrival.
   */
  async due(minutes: number, limit: number): Promise<string[]> {
    const { rows } = await this.db.query<{ id: string }>(
      `SELECT i.id FROM payment_intents i
         LEFT JOIN withdrawal_promises p ON p.intent_id = i.id
        WHERE ${MPESA_WITHDRAWAL}
          AND i.status NOT IN ('FAILED', 'CANCELLED')
          AND COALESCE(i.settled_at, now()) - i.created_at >= make_interval(mins => $1)
          AND i.created_at > now() - make_interval(hours => $3)
          AND (p.intent_id IS NULL OR (p.paid_at IS NULL AND p.skipped_reason IS NULL))
        ORDER BY i.created_at LIMIT $2`,
      [minutes, limit, LOOKBACK_HOURS],
    );
    return rows.map((r) => r.id);
  }

  /**
   * Creates the promise row if the alert never did, then locks it. A second
   * poller waits here until the first commits, and then sees its decision.
   */
  async claim(q: Queryable, intentId: string, partyId: string): Promise<WithdrawalPromise> {
    await this.flag(q, intentId, partyId);
    const { rows } = await q.query<PromiseRow>('SELECT * FROM withdrawal_promises WHERE intent_id = $1 FOR UPDATE', [intentId]);
    return toPromise(rows[0]);
  }

  /**
   * Takes the customer's one payout for today. False when they already
   * have one: the unique index decides, so two withdrawals racing to be a
   * customer's first late one of the day cannot both win.
   */
  async reservePayout(q: Queryable, intentId: string, creditAmount: string): Promise<boolean> {
    await q.query('SAVEPOINT promise_payout');
    try {
      await q.query(
        `UPDATE withdrawal_promises
            SET paid_at = now(), credit_amount = $2, payout_day = (now() AT TIME ZONE 'Africa/Nairobi')::date
          WHERE intent_id = $1`,
        [intentId, creditAmount],
      );
      await q.query('RELEASE SAVEPOINT promise_payout');
      return true;
    } catch (err) {
      await q.query('ROLLBACK TO SAVEPOINT promise_payout');
      if ((err as { code?: string }).code === '23505') return false;
      throw err;
    }
  }

  async markSkipped(q: Queryable, intentId: string, reason: string): Promise<void> {
    await q.query('UPDATE withdrawal_promises SET skipped_reason = $2 WHERE intent_id = $1', [intentId, reason]);
  }

  async recordPayout(q: Queryable, intentId: string, ledgerTxId: string, feeRefund: string | null): Promise<void> {
    await q.query('UPDATE withdrawal_promises SET ledger_tx_id = $2, fee_refund = $3 WHERE intent_id = $1', [intentId, ledgerTxId, feeRefund]);
  }

  /** Paid promises whose withdrawal has since reached a terminal state, so its fee is now known. */
  async awaitingFee(limit: number): Promise<string[]> {
    const { rows } = await this.db.query<{ id: string }>(
      `SELECT p.intent_id AS id FROM withdrawal_promises p JOIN payment_intents i ON i.id = p.intent_id
        WHERE p.paid_at IS NOT NULL AND p.fee_refund IS NULL AND i.status IN ('SETTLED', 'FAILED', 'CANCELLED')
        ORDER BY p.paid_at LIMIT $1`,
      [limit],
    );
    return rows.map((r) => r.id);
  }

  async lockAwaitingFee(q: Queryable, intentId: string): Promise<WithdrawalPromise | null> {
    const { rows } = await q.query<PromiseRow>(
      'SELECT * FROM withdrawal_promises WHERE intent_id = $1 AND paid_at IS NOT NULL AND fee_refund IS NULL FOR UPDATE',
      [intentId],
    );
    return rows[0] ? toPromise(rows[0]) : null;
  }

  async setFeeRefund(q: Queryable, intentId: string, feeRefund: string): Promise<void> {
    await q.query('UPDATE withdrawal_promises SET fee_refund = $2 WHERE intent_id = $1', [intentId, feeRefund]);
  }

  async forIntents(ids: string[]): Promise<Map<string, WithdrawalPromise>> {
    if (ids.length === 0) return new Map();
    const { rows } = await this.db.query<PromiseRow>('SELECT * FROM withdrawal_promises WHERE intent_id = ANY($1)', [ids]);
    return new Map(rows.map((r) => [r.intent_id, toPromise(r)]));
  }

  /**
   * How M-Pesa withdrawals did over the last `days` days. Failed and cancelled
   * ones are left out: they never arrived, so they say nothing about speed.
   */
  async stats(days: number): Promise<WithdrawalStats> {
    const { rows } = await this.db.query<{ count: string; median: number | null; paid: string }>(
      `SELECT count(*) AS count,
              percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (i.settled_at - i.created_at))::float8)
                FILTER (WHERE i.settled_at IS NOT NULL) AS median,
              count(p.paid_at) AS paid
         FROM payment_intents i LEFT JOIN withdrawal_promises p ON p.intent_id = i.id
        WHERE ${MPESA_WITHDRAWAL}
          AND i.status NOT IN ('FAILED', 'CANCELLED')
          AND i.created_at > now() - make_interval(days => $1)`,
      [days],
    );
    const count = Number(rows[0].count);
    return {
      count,
      medianSeconds: rows[0].median === null ? null : Math.round(Number(rows[0].median)),
      promisePayoutShare: count === 0 ? 0 : Number(rows[0].paid) / count,
    };
  }
}

function toPromise(row: PromiseRow): WithdrawalPromise {
  return {
    intentId: row.intent_id,
    partyId: row.party_id,
    flaggedAt: row.flagged_at,
    paidAt: row.paid_at,
    creditAmount: row.credit_amount,
    feeRefund: row.fee_refund,
    skippedReason: row.skipped_reason,
  };
}
