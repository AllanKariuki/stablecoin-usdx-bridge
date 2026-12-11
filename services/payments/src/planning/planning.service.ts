import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { CoreLedgerClient, LedgerError, LedgerHold } from '../core-ledger/core-ledger.client';
import { DbService } from '../db/db.service';
import { IntentsService } from '../intents/intents.service';
import { decimalsFor, fromScaled, toScaled } from '../money/money';
import { Category, CATEGORIES, isCategory } from './categories';
import { Goal, PlanningRepository } from './planning.repository';
import { listOutflows, monthRange, Outflow, pctOf, sumSpent } from './spend';

const ledgerMessages: Record<string, string> = {
  INSUFFICIENT_FUNDS: 'not enough available balance in the wallet for that amount',
  HOLD_NOT_ACTIVE: 'this goal has no active savings left; create a new goal',
  HOLD_INSUFFICIENT: 'that is more than this goal has saved',
};

@Injectable()
export class PlanningService {
  constructor(
    private readonly repo: PlanningRepository,
    private readonly db: DbService,
    private readonly ledger: CoreLedgerClient,
    private readonly intents: IntentsService,
  ) {}

  async transactions(partyId: string, month?: string) {
    const range = monthRange(month);
    return { month: range.month, transactions: await listOutflows(this.db, partyId, range.from, range.to) };
  }

  async recategorize(partyId: string, intentId: string, category: unknown): Promise<void> {
    if (!isCategory(category)) throw new BadRequestException(`category must be one of ${CATEGORIES.join(', ')}`);
    if (!(await this.repo.ownsIntent(intentId, partyId))) throw new NotFoundException('no such payment intent');
    await this.repo.setCategory(intentId, partyId, category);
  }

  async budgets(partyId: string, month?: string) {
    const range = monthRange(month);
    const outflows = await listOutflows(this.db, partyId, range.from, range.to);
    const budgets = (await this.repo.listBudgets(partyId)).map((b) => {
      const decimals = decimalsFor(b.currency);
      const limit = toScaled(b.monthlyLimit, decimals);
      const spent = sumSpent(outflows, b.currency, b.category);
      return {
        ...b,
        spent: fromScaled(spent, decimals),
        remaining: fromScaled(limit - spent, decimals),
        pct: pctOf(spent, limit),
      };
    });
    return { month: range.month, budgets };
  }

  async upsertBudget(partyId: string, body: { category?: string; currency?: string; monthlyLimit?: string }) {
    if (!isCategory(body.category)) throw new BadRequestException(`category must be one of ${CATEGORIES.join(', ')}`);
    if (!/^[A-Za-z]{2,10}$/.test(body.currency ?? '')) throw new BadRequestException('currency is required');
    const currency = body.currency!.toUpperCase();
    this.intents.assertAmount(body.monthlyLimit ?? '', currency);
    return this.repo.upsertBudget(partyId, body.category, currency, body.monthlyLimit!);
  }

  async deleteBudget(partyId: string, id: string): Promise<void> {
    if (!(await this.repo.deleteBudget(id, partyId))) throw new NotFoundException('no such budget');
  }

  async insights(partyId: string, months: number) {
    const current = monthRange();
    const first = new Date(Date.UTC(current.from.getUTCFullYear(), current.from.getUTCMonth() - (months - 1), 1));
    const outflows = await listOutflows(this.db, partyId, first, current.to);
    const deposits = await this.repo.depositsByMonth(partyId, first);

    const perMonth = [];
    for (let i = 0; i < months; i++) {
      const { month } = monthRange(isoMonth(new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + i, 1))));
      const inMonth = outflows.filter((o) => isoMonth(o.settledAt) === month);
      const dep = deposits.filter((d) => d.month === month);
      perMonth.push({
        month,
        spent: totals(inMonth),
        // Deposits only: a wallet transfer is recorded as the payer's intent,
        // so there is no payee-side row to count as an inflow.
        inflows: totals(dep.map((d) => ({ amount: d.amount, currency: d.currency }))),
      });
    }

    const now = outflows.filter((o) => isoMonth(o.settledAt) === current.month);
    const top = new Map<string, { counterparty: string; currency: string; scaled: bigint }>();
    for (const o of now) {
      const label = o.counterparty || 'Other';
      const key = `${label}|${o.currency}`;
      const entry = top.get(key) ?? { counterparty: label, currency: o.currency, scaled: 0n };
      entry.scaled += toScaled(o.amount, decimalsFor(o.currency));
      top.set(key, entry);
    }
    return {
      months: perMonth,
      categories: spendByCategory(now),
      topCounterparties: [...top.values()]
        .sort((a, b) => (a.scaled < b.scaled ? 1 : -1))
        .slice(0, 5)
        .map((t) => ({ counterparty: t.counterparty, currency: t.currency, amount: fromScaled(t.scaled, decimalsFor(t.currency)) })),
    };
  }

  // --- Savings goals. The money is a core-ledger fund hold on the goal's wallet. ---

  async createGoal(partyId: string, body: { name?: string; walletId?: string; targetAmount?: string; targetDate?: string }) {
    if (!body.name?.trim()) throw new BadRequestException('name is required');
    if (body.targetDate && !/^\d{4}-\d{2}-\d{2}$/.test(body.targetDate)) throw new BadRequestException('targetDate must be YYYY-MM-DD');
    const wallet = body.walletId ? await this.ledger.getWallet(body.walletId, partyId) : null;
    if (!wallet || wallet.user_id !== partyId) throw new NotFoundException('no such wallet');
    if (wallet.status !== 'ACTIVE') throw new BadRequestException(`wallet ${wallet.id} is ${wallet.status}; a goal needs an ACTIVE wallet`);
    const currency = wallet.currency.toUpperCase();
    this.intents.assertAmount(body.targetAmount ?? '', currency);
    const goal = await this.repo.createGoal({
      partyId,
      name: body.name.trim(),
      walletId: wallet.id,
      currency,
      targetAmount: body.targetAmount!,
      targetDate: body.targetDate ?? null,
    });
    return this.render(goal, null);
  }

  async goals(partyId: string) {
    const goals = await this.repo.listGoals(partyId);
    return { goals: await Promise.all(goals.map(async (g) => this.render(g, await this.hold(g)))) };
  }

  async contribute(partyId: string, goalId: string, amount: string, clientKey: string) {
    const goal = await this.openGoal(partyId, goalId);
    this.intents.assertAmount(amount, goal.currency);
    const hold = await this.ledgerCall(async () => {
      // shortcut: auto-save is not built; a scheduled payment of kind GOAL
      // would call this method on each run (key: the run's idempotency key).
      if (!goal.holdId) {
        const created = await this.ledger.createHold({
          walletId: goal.walletId,
          amount,
          reference: goal.id,
          idempotencyKey: `goal-hold:${goal.id}`,
          actor: partyId,
        });
        await this.repo.setHold(goal.id, created.id);
        return created;
      }
      return this.ledger.topUpHold({
        holdId: goal.holdId,
        amount,
        idempotencyKey: `goal-topup:${goal.id}:${clientKey}`,
        actor: partyId,
      });
    });
    await this.repo.recordMovement(goal.id, 'CONTRIBUTE', amount, clientKey);
    return this.render(goal, hold);
  }

  async withdraw(partyId: string, goalId: string, amount: string, clientKey: string) {
    const goal = await this.openGoal(partyId, goalId);
    this.intents.assertAmount(amount, goal.currency);
    if (!goal.holdId) throw new ConflictException('nothing is saved in this goal yet');
    const hold = await this.ledgerCall(() =>
      this.ledger.releaseHold({ holdId: goal.holdId!, amount, idempotencyKey: `goal-release:${goal.id}:${clientKey}`, actor: partyId }),
    );
    await this.repo.recordMovement(goal.id, 'WITHDRAW', amount, clientKey);
    return this.render(goal, hold);
  }

  async close(partyId: string, goalId: string) {
    const goal = await this.own(partyId, goalId);
    if (goal.status === 'CLOSED') return this.render(goal, null);
    if (goal.holdId) {
      await this.ledgerCall(() =>
        this.ledger.releaseHold({ holdId: goal.holdId!, idempotencyKey: `goal-close:${goal.id}`, actor: partyId }),
      );
    }
    await this.repo.close(goal.id);
    return this.render({ ...goal, status: 'CLOSED' }, null);
  }

  private async own(partyId: string, goalId: string): Promise<Goal> {
    const goal = await this.repo.findGoal(goalId);
    // 404 for somebody else's goal, so ids do not leak.
    if (!goal || goal.partyId !== partyId) throw new NotFoundException('no such goal');
    return goal;
  }

  private async openGoal(partyId: string, goalId: string): Promise<Goal> {
    const goal = await this.own(partyId, goalId);
    if (goal.status === 'CLOSED') throw new ConflictException('this goal is closed');
    return goal;
  }

  private async hold(goal: Goal): Promise<LedgerHold | null> {
    return goal.holdId && goal.status !== 'CLOSED' ? this.ledger.getHold(goal.holdId, goal.partyId) : null;
  }

  private async ledgerCall<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      const message = err instanceof LedgerError && err.terminal ? ledgerMessages[err.code] : undefined;
      if (message) throw new ConflictException(message);
      throw err;
    }
  }

  private render(goal: Goal, hold: LedgerHold | null) {
    const decimals = decimalsFor(goal.currency);
    const saved = toScaled(hold?.remaining ?? '0', decimals);
    const target = toScaled(goal.targetAmount, decimals);
    return {
      id: goal.id,
      name: goal.name,
      walletId: goal.walletId,
      currency: goal.currency,
      targetAmount: goal.targetAmount,
      targetDate: goal.targetDate,
      saved: fromScaled(saved, decimals),
      pct: pctOf(saved, target),
      // Computed, not stored: contributions stay open past the target.
      status: goal.status === 'ACTIVE' && saved >= target ? 'COMPLETED' : goal.status,
    };
  }
}

function isoMonth(d: Date): string {
  return d.toISOString().slice(0, 7);
}

function totals(items: Array<{ amount: string; currency: string }>) {
  const sums = new Map<string, bigint>();
  for (const i of items) sums.set(i.currency, (sums.get(i.currency) ?? 0n) + toScaled(i.amount, decimalsFor(i.currency)));
  return [...sums].map(([currency, s]) => ({ currency, amount: fromScaled(s, decimalsFor(currency)) }));
}

function spendByCategory(outflows: Outflow[]) {
  const sums = new Map<string, { category: Category; currency: string; scaled: bigint }>();
  for (const o of outflows) {
    const key = `${o.category}|${o.currency}`;
    const entry = sums.get(key) ?? { category: o.category, currency: o.currency, scaled: 0n };
    entry.scaled += toScaled(o.amount, decimalsFor(o.currency));
    sums.set(key, entry);
  }
  return [...sums.values()].map((e) => ({ category: e.category, currency: e.currency, amount: fromScaled(e.scaled, decimalsFor(e.currency)) }));
}
