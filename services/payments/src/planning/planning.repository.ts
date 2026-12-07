import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DbService } from '../db/db.service';

export interface Budget {
  id: string;
  category: string;
  currency: string;
  monthlyLimit: string;
}

export interface Goal {
  id: string;
  partyId: string;
  name: string;
  walletId: string;
  currency: string;
  targetAmount: string;
  targetDate: string | null;
  holdId: string | null;
  status: 'ACTIVE' | 'COMPLETED' | 'CLOSED';
  createdAt: Date;
}

type Row = Record<string, any>;

@Injectable()
export class PlanningRepository {
  constructor(private readonly db: DbService) {}

  /** Whether `intentId` belongs to `partyId`. */
  async ownsIntent(intentId: string, partyId: string): Promise<boolean> {
    const { rows } = await this.db.query('SELECT 1 FROM payment_intents WHERE id = $1 AND party_id = $2', [intentId, partyId]);
    return rows.length > 0;
  }

  async setCategory(intentId: string, partyId: string, category: string): Promise<void> {
    await this.db.query(
      `INSERT INTO intent_categories (intent_id, party_id, category) VALUES ($1,$2,$3)
       ON CONFLICT (intent_id) DO UPDATE SET category = EXCLUDED.category, updated_at = now()`,
      [intentId, partyId, category],
    );
  }

  async listBudgets(partyId: string): Promise<Budget[]> {
    const { rows } = await this.db.query<Row>('SELECT * FROM budgets WHERE party_id = $1 ORDER BY category, currency', [partyId]);
    return rows.map(toBudget);
  }

  async upsertBudget(partyId: string, category: string, currency: string, monthlyLimit: string): Promise<Budget> {
    const { rows } = await this.db.query<Row>(
      `INSERT INTO budgets (id, party_id, category, currency, monthly_limit) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (party_id, category, currency)
       DO UPDATE SET monthly_limit = EXCLUDED.monthly_limit, updated_at = now()
       RETURNING *`,
      [`bud_${randomUUID()}`, partyId, category, currency, monthlyLimit],
    );
    return toBudget(rows[0]);
  }

  async deleteBudget(id: string, partyId: string): Promise<boolean> {
    const { rows } = await this.db.query('DELETE FROM budgets WHERE id = $1 AND party_id = $2 RETURNING id', [id, partyId]);
    return rows.length > 0;
  }

  /** Settled deposits per month and currency, from `from`. Payee-side transfers have no intent of their own, so they are not here. */
  async depositsByMonth(partyId: string, from: Date): Promise<Array<{ month: string; currency: string; amount: string }>> {
    const { rows } = await this.db.query<Row>(
      `SELECT to_char(settled_at AT TIME ZONE 'UTC', 'YYYY-MM') AS month, upper(currency) AS currency, amount
         FROM payment_intents
        WHERE party_id = $1 AND status = 'SETTLED' AND direction = 'DEPOSIT' AND settled_at >= $2`,
      [partyId, from],
    );
    return rows as Array<{ month: string; currency: string; amount: string }>;
  }

  async createGoal(input: Pick<Goal, 'partyId' | 'name' | 'walletId' | 'currency' | 'targetAmount' | 'targetDate'>): Promise<Goal> {
    const { rows } = await this.db.query<Row>(
      `INSERT INTO savings_goals (id, party_id, name, wallet_id, currency, target_amount, target_date)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *, target_date::text AS target_date`,
      [`goal_${randomUUID()}`, input.partyId, input.name, input.walletId, input.currency, input.targetAmount, input.targetDate],
    );
    return toGoal(rows[0]);
  }

  async findGoal(id: string): Promise<Goal | null> {
    const { rows } = await this.db.query<Row>(`SELECT *, target_date::text AS target_date FROM savings_goals WHERE id = $1`, [id]);
    return rows[0] ? toGoal(rows[0]) : null;
  }

  async listGoals(partyId: string): Promise<Goal[]> {
    const { rows } = await this.db.query<Row>(
      `SELECT *, target_date::text AS target_date FROM savings_goals WHERE party_id = $1 ORDER BY created_at DESC`,
      [partyId],
    );
    return rows.map(toGoal);
  }

  async setHold(id: string, holdId: string): Promise<void> {
    await this.db.query('UPDATE savings_goals SET hold_id = $2, updated_at = now() WHERE id = $1', [id, holdId]);
  }

  async close(id: string): Promise<void> {
    await this.db.query(`UPDATE savings_goals SET status = 'CLOSED', updated_at = now() WHERE id = $1`, [id]);
  }

  async recordMovement(goalId: string, kind: 'CONTRIBUTE' | 'WITHDRAW', amount: string, idempotencyKey: string): Promise<void> {
    await this.db.query(
      `INSERT INTO goal_movements (id, goal_id, kind, amount, idempotency_key) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (idempotency_key) DO NOTHING`,
      [`gm_${randomUUID()}`, goalId, kind, amount, idempotencyKey],
    );
  }
}

function toBudget(r: Row): Budget {
  return { id: r.id, category: r.category, currency: r.currency, monthlyLimit: r.monthly_limit };
}

function toGoal(r: Row): Goal {
  return {
    id: r.id,
    partyId: r.party_id,
    name: r.name,
    walletId: r.wallet_id,
    currency: r.currency,
    targetAmount: r.target_amount,
    targetDate: r.target_date,
    holdId: r.hold_id,
    status: r.status,
    createdAt: r.created_at,
  };
}
