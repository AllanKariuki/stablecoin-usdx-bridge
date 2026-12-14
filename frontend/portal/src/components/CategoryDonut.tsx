import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { categoryLabel } from '@damp/web-shared/api';

const COLORS = ['#1463d6', '#0e9f8e', '#6d4ed8', '#d97706', '#b42318', '#1fd3e6', '#0e2463', '#6b7790'];

/** Spend by category in one currency. Numbers are plotted only; the legend shows the exact strings. */
export default function CategoryDonut({ rows, currency, label = categoryLabel, empty = 'No spending this month yet.' }: { rows: Array<{ category: string; amount: string }>; currency: string; label?: (category: string) => string; empty?: string }) {
  const data = rows.map(({ category, amount }) => ({ name: label(category), value: Number(amount), amount }));
  if (!data.length) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <div className="h-44 w-44 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" innerRadius={48} outerRadius={80} paddingAngle={2}>
              {data.map((d, i) => (
                <Cell key={d.name} fill={COLORS[i % COLORS.length]} />
              ))}
            </Pie>
            <Tooltip formatter={(_v, _n, p) => `${currency} ${(p.payload as { amount: string }).amount}`} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="flex flex-col gap-1.5 text-sm">
        {data.map((d, i) => (
          <li key={d.name} className="flex items-center gap-2">
            <span className="size-2.5 rounded-full" style={{ background: COLORS[i % COLORS.length] }} aria-hidden />
            <span className="text-ink">{d.name}</span>
            <span className="tabular-nums text-muted">
              {currency} {d.amount}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
