export type BudgetTone = 'danger' | 'warn' | 'ok';

/** Red at or over the limit, amber from 80%, else on track. */
export const budgetTone = (pct: number): BudgetTone => (pct >= 100 ? 'danger' : pct >= 80 ? 'warn' : 'ok');

export const currentMonth = () => new Date().toISOString().slice(0, 7);

/** Currencies in a list of per-currency rows, biggest first as the API returned them. */
export const currenciesOf = (rows: Array<{ currency: string }>) => [...new Set(rows.map((r) => r.currency))];
