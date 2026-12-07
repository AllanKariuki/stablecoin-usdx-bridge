import { del, get, post, put, withIdempotency } from './client';

/**
 * Financial planning (services/payments' /planning, proxied by bff). Amounts
 * are decimal strings with a separate currency, never floats; spend is the
 * party's settled outflows in the currency the payee received.
 */
export const PLANNING_CATEGORIES = [
  'GROCERIES', 'UTILITIES', 'AIRTIME', 'INTERNET_TV', 'STREAMING', 'SHOPPING', 'EDUCATION', 'GOVERNMENT',
  'TRANSPORT', 'FOOD', 'HEALTH', 'RENT', 'TRANSFERS', 'BILLS', 'CASH_OUT', 'OTHER',
] as const;
export type PlanningCategory = (typeof PLANNING_CATEGORIES)[number];

export const categoryLabel = (c: string) => c.charAt(0) + c.slice(1).toLowerCase().replace(/_/g, ' ');

export interface PlanningTransaction {
  intentId: string;
  category: PlanningCategory;
  amount: string;
  currency: string;
  counterparty: string;
  settledAt: string;
}

export interface PlanningBudget {
  id: string;
  category: PlanningCategory;
  currency: string;
  monthlyLimit: string;
  spent: string;
  remaining: string;
  pct: number;
}

export interface SavingsGoal {
  id: string;
  name: string;
  walletId: string;
  currency: string;
  targetAmount: string;
  targetDate: string | null;
  saved: string;
  pct: number;
  status: 'ACTIVE' | 'COMPLETED' | 'CLOSED';
}

interface CurrencyTotal {
  currency: string;
  amount: string;
}

export interface PlanningInsights {
  months: Array<{ month: string; spent: CurrencyTotal[]; inflows: CurrencyTotal[] }>;
  categories: Array<CurrencyTotal & { category: PlanningCategory }>;
  topCounterparties: Array<CurrencyTotal & { counterparty: string }>;
}

const enc = encodeURIComponent;

export const planningApi = {
  transactions: (month?: string) => get<{ month: string; transactions: PlanningTransaction[] }>('/planning/transactions', { month }),
  setCategory: (intentId: string, category: PlanningCategory) =>
    put<{ intentId: string; category: PlanningCategory }>(`/planning/transactions/${enc(intentId)}/category`, { category }),
  budgets: (month?: string) => get<{ month: string; budgets: PlanningBudget[] }>('/planning/budgets', { month }),
  saveBudget: (input: { category: PlanningCategory; currency: string; monthlyLimit: string }) =>
    post<{ id: string }>('/planning/budgets', input),
  deleteBudget: (id: string) => del<void>(`/planning/budgets/${enc(id)}`),
  insights: (months = 6) => get<PlanningInsights>('/planning/insights', { months }),
  goals: () => get<{ goals: SavingsGoal[] }>('/planning/goals'),
  createGoal: (input: { name: string; walletId: string; targetAmount: string; targetDate?: string }) =>
    post<SavingsGoal>('/planning/goals', input),
  contribute: (id: string, amount: string, key: string) =>
    post<SavingsGoal>(`/planning/goals/${enc(id)}/contribute`, { amount }, withIdempotency(key)),
  withdraw: (id: string, amount: string, key: string) =>
    post<SavingsGoal>(`/planning/goals/${enc(id)}/withdraw`, { amount }, withIdempotency(key)),
  close: (id: string) => post<SavingsGoal>(`/planning/goals/${enc(id)}/close`),
};
