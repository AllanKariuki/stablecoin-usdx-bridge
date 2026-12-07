import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DbService, Queryable } from '../db/db.service';

export type Frequency = 'ONCE' | 'WEEKLY' | 'MONTHLY' | 'EVERY_N_DAYS';
export type ScheduleStatus = 'ACTIVE' | 'PAUSED' | 'CANCELLED' | 'COMPLETED';

export interface ScheduledPayment {
  id: string;
  partyId: string;
  beneficiaryId: string | null;
  merchantId: string | null;
  billReference: string | null;
  amount: string;
  currency: string;
  sourceWalletId: string | null;
  description: string;
  frequency: Frequency;
  intervalDays: number | null;
  nextRunAt: Date;
  endAt: Date | null;
  remainingRuns: number | null;
  runsDone: number;
  attempt: number;
  status: ScheduleStatus;
  createdAt: Date;
}

export interface ScheduledRun {
  occurrence: number;
  intentId: string | null;
  status: 'SUCCEEDED' | 'FAILED';
  error: string;
  createdAt: Date;
}

export type NewSchedule = Pick<
  ScheduledPayment,
  'partyId' | 'beneficiaryId' | 'merchantId' | 'billReference' | 'amount' | 'currency' | 'sourceWalletId' | 'description' | 'frequency' | 'intervalDays' | 'nextRunAt' | 'endAt' | 'remainingRuns'
>;

@Injectable()
export class ScheduledRepository {
  constructor(private readonly db: DbService) {}

  async create(input: NewSchedule, q: Queryable = this.db): Promise<ScheduledPayment> {
    const { rows } = await q.query<Row>(
      `INSERT INTO scheduled_payments
         (id, party_id, beneficiary_id, amount, currency, source_wallet_id, description,
          frequency, interval_days, next_run_at, end_at, remaining_runs, start_at, merchant_id, bill_reference)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$10,$13,$14) RETURNING *`,
      [
        `sch_${randomUUID()}`,
        input.partyId,
        input.beneficiaryId,
        input.amount,
        input.currency,
        input.sourceWalletId,
        input.description,
        input.frequency,
        input.intervalDays,
        input.nextRunAt,
        input.endAt,
        input.remainingRuns,
        input.merchantId,
        input.billReference,
      ],
    );
    return toSchedule(rows[0]);
  }

  async find(id: string): Promise<ScheduledPayment | null> {
    const { rows } = await this.db.query<Row>('SELECT * FROM scheduled_payments WHERE id = $1', [id]);
    return rows[0] ? toSchedule(rows[0]) : null;
  }

  async listForParty(partyId: string): Promise<ScheduledPayment[]> {
    const { rows } = await this.db.query<Row>(
      'SELECT * FROM scheduled_payments WHERE party_id = $1 ORDER BY created_at DESC',
      [partyId],
    );
    return rows.map(toSchedule);
  }

  async runsFor(scheduleId: string): Promise<ScheduledRun[]> {
    const { rows } = await this.db.query<Record<string, any>>(
      'SELECT * FROM scheduled_payment_runs WHERE schedule_id = $1 ORDER BY occurrence DESC',
      [scheduleId],
    );
    return rows.map((r) => ({
      occurrence: r.occurrence,
      intentId: r.intent_id,
      status: r.status,
      error: r.error,
      createdAt: r.created_at,
    }));
  }

  /**
   * Moves a schedule between statuses; null when it is not in one of `from`.
   * Resuming a schedule whose next run is already past runs it at the next
   * sweep instead of replaying the missed time.
   */
  async transition(
    id: string,
    partyId: string,
    from: ScheduleStatus[],
    to: ScheduleStatus,
    q: Queryable = this.db,
  ): Promise<ScheduledPayment | null> {
    const { rows } = await q.query<Row>(
      `UPDATE scheduled_payments
          SET status = $3, updated_at = now(),
              next_run_at = CASE WHEN $3 = 'ACTIVE' THEN GREATEST(next_run_at, now()) ELSE next_run_at END
        WHERE id = $1 AND party_id = $2 AND status = ANY($4)
      RETURNING *`,
      [id, partyId, to, from],
    );
    return rows[0] ? toSchedule(rows[0]) : null;
  }

  /**
   * Claims due schedules on a lease — the claimConverting shape (FOR UPDATE
   * SKIP LOCKED), so every payments replica can run a poller and each row
   * goes to one of them; a poller that dies leaves its rows due again once
   * the lease runs out.
   */
  async claimDue(limit: number, leaseSeconds: number): Promise<ScheduledPayment[]> {
    const { rows } = await this.db.query<Row>(
      `UPDATE scheduled_payments
          SET lease_until = now() + make_interval(secs => $2)
        WHERE id IN (
              SELECT id FROM scheduled_payments
               WHERE status = 'ACTIVE' AND next_run_at <= now()
                 AND (lease_until IS NULL OR lease_until < now())
               ORDER BY next_run_at
               FOR UPDATE SKIP LOCKED
               LIMIT $1)
      RETURNING *`,
      [limit, leaseSeconds],
    );
    return rows.map(toSchedule);
  }

  /** Records the occurrence's outcome; a re-run of the same occurrence is a no-op. */
  async insertRun(
    q: Queryable,
    scheduleId: string,
    occurrence: number,
    intentId: string | null,
    status: 'SUCCEEDED' | 'FAILED',
    error = '',
  ): Promise<void> {
    await q.query(
      `INSERT INTO scheduled_payment_runs (id, schedule_id, occurrence, intent_id, status, error)
       VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (schedule_id, occurrence) DO NOTHING`,
      [`run_${randomUUID()}`, scheduleId, occurrence, intentId, status, error.slice(0, 2000)],
    );
  }

  /**
   * Moves on to the next occurrence. A schedule that was paused or cancelled
   * while its run was in flight keeps that status; only an ACTIVE one can
   * complete.
   */
  async advance(q: Queryable, id: string): Promise<void> {
    const { rows } = await q.query<Row>('SELECT * FROM scheduled_payments WHERE id = $1 FOR UPDATE', [id]);
    const row = rows[0];
    if (!row) return;
    const next = nextSlot(row.frequency, row.start_at, row.interval_days, new Date());
    await q.query(
      `UPDATE scheduled_payments s
          SET runs_done = runs_done + 1, attempt = 0, lease_until = NULL, updated_at = now(),
              remaining_runs = remaining_runs - 1,
              next_run_at = $2,
              status = CASE WHEN s.status = 'ACTIVE'
                             AND (s.frequency = 'ONCE' OR s.remaining_runs = 1 OR (s.end_at IS NOT NULL AND $2 > s.end_at))
                            THEN 'COMPLETED' ELSE s.status END
        WHERE s.id = $1`,
      [id, next],
    );
  }

  /** A failed try that will be retried: back off and release the lease. */
  async retryLater(id: string, attempt: number, delayMinutes: number): Promise<void> {
    await this.db.query(
      `UPDATE scheduled_payments
          SET attempt = $2, next_run_at = now() + make_interval(mins => $3), lease_until = NULL, updated_at = now()
        WHERE id = $1`,
      [id, attempt, delayMinutes],
    );
  }
}

type Row = Record<string, any>;

function toSchedule(row: Row): ScheduledPayment {
  return {
    id: row.id,
    partyId: row.party_id,
    beneficiaryId: row.beneficiary_id,
    merchantId: row.merchant_id,
    billReference: row.bill_reference,
    amount: row.amount,
    currency: row.currency,
    sourceWalletId: row.source_wallet_id,
    description: row.description,
    frequency: row.frequency,
    intervalDays: row.interval_days,
    nextRunAt: row.next_run_at,
    endAt: row.end_at,
    remainingRuns: row.remaining_runs,
    runsDone: row.runs_done,
    attempt: row.attempt,
    status: row.status,
    createdAt: row.created_at,
  };
}

/**
 * The first slot after `now` on the schedule anchored at `start`: slot i is
 * start + i steps, months clamped to the month's last day (Jan 31 → Feb 28 →
 * Mar 31). Anchoring keeps retries and late runs from drifting the schedule,
 * and slots missed while paused or down are skipped, never paid in a batch.
 */
export function nextSlot(frequency: string, start: Date, intervalDays: number | null, now: Date): Date {
  if (frequency === 'ONCE') return start;
  const slot = (i: number): Date => {
    if (frequency !== 'MONTHLY') {
      return new Date(start.getTime() + i * (frequency === 'WEEKLY' ? 7 : intervalDays!) * 86_400_000);
    }
    const d = new Date(start);
    const day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + i);
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, last));
    return d;
  };
  let i = 1;
  while (slot(i) <= now) i++;
  return slot(i);
}
