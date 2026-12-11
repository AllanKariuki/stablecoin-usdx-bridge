import { apiErrorMessage, loansApi } from '@damp/web-shared/api';
import { useAsync } from '@damp/web-shared/lib';
import { Card, CardHeader, ErrorState, Skeleton } from '@damp/web-shared/ui';

const MIN = 300;
const MAX = 850;

export default function ScoreTab() {
  const score = useAsync(() => loansApi.creditScore(), []);
  return (
    <Card>
      <CardHeader title="Your credit score" description="Built from your verification, how long you have been here, recent deposits and how you repay. Every factor is shown." />
      {score.error ? (
        <ErrorState message={apiErrorMessage(score.error)} onRetry={score.reload} />
      ) : !score.data ? (
        <Skeleton className="h-32 w-full" />
      ) : (
        <>
          <p className="text-5xl font-bold tabular-nums text-navy">{score.data.score}</p>
          <div
            role="meter"
            aria-label="Credit score"
            aria-valuemin={MIN}
            aria-valuemax={MAX}
            aria-valuenow={score.data.score}
            className="my-3 h-3 w-full overflow-hidden rounded-full bg-neutral-tint"
          >
            <div className="h-full rounded-full bg-action" style={{ width: `${((score.data.score - MIN) / (MAX - MIN)) * 100}%` }} />
          </div>
          <p className="mb-5 flex justify-between text-xs text-subtle"><span>{MIN}</span><span>{MAX}</span></p>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {score.data.factors.map((f) => (
              <li key={f.name} className="flex items-center justify-between gap-3 rounded-card border border-line p-4">
                <span>
                  <span className="block font-semibold text-ink">{f.name}</span>
                  <span className="block text-sm text-muted">{f.detail}</span>
                </span>
                <span className={`font-mono text-sm font-semibold tabular-nums ${f.impact < 0 ? 'text-danger' : 'text-action-ink'}`}>
                  {f.impact > 0 ? '+' : ''}{f.impact}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
