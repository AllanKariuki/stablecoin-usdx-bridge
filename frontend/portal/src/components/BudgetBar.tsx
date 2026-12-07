import { budgetTone, type BudgetTone } from '../lib/planning';

const FILL: Record<BudgetTone, string> = { danger: 'bg-danger', warn: 'bg-warn', ok: 'bg-action' };

/** Progress toward a budget limit (goals pass tone="ok": nearing the target is good news); the fill colour carries the state, the label carries it for everyone else. */
export default function BudgetBar({ pct, label, tone = budgetTone(pct) }: { pct: number; label: string; tone?: BudgetTone }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.min(Math.round(pct), 100)}
      data-tone={tone}
      className="h-2 w-full overflow-hidden rounded-full bg-neutral-tint"
    >
      <div className={`h-full rounded-full ${FILL[tone]}`} style={{ width: `${Math.min(pct, 100)}%` }} />
    </div>
  );
}
