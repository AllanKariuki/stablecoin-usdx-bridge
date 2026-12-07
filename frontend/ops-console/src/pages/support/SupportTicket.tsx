import { useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCheck, UserPlus } from 'lucide-react';
import { apiErrorMessage } from '@damp/web-shared/api';
import { supportApi } from '@damp/web-shared/api/support';
import { useAuth } from '@damp/web-shared/auth';
import { formatDateTime, humanize, useAsync } from '@damp/web-shared/lib';
import { Button, Callout, Card, CardHeader, ErrorState, KeyValueList, MonoRef, PageHeader, Skeleton, StatusBadge, Textarea } from '@damp/web-shared/ui';
import { BackLink, DetailGrid } from '../../components/Detail';

export default function SupportTicket() {
  const { ticketId = '' } = useParams();
  const { user } = useAuth();
  const thread = useAsync(() => supportApi.queueTicket(ticketId), [ticketId]);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  if (thread.error) {
    return (
      <>
        <BackLink to="/support">Support queue</BackLink>
        <ErrorState title="This ticket didn't load" message={apiErrorMessage(thread.error)} onRetry={thread.reload} />
      </>
    );
  }
  const t = thread.data?.ticket;
  const closed = t?.status === 'CLOSED';

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setActionError(null);
    try {
      await action();
      thread.reload();
    } catch (err) {
      setActionError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const reply = (e: FormEvent) => {
    e.preventDefault();
    if (body.trim()) void run(async () => { await supportApi.staffReply(ticketId, body.trim()); setBody(''); });
  };

  return (
    <>
      <BackLink to="/support">Support queue</BackLink>
      <PageHeader
        eyebrow="Support ticket"
        title={t ? t.subject : <Skeleton className="h-8 w-64" />}
        actions={
          t &&
          !closed && (
            <>
              {t.assignee !== user?.id && (
                <Button variant="secondary" icon={<UserPlus className="size-4" aria-hidden />} disabled={busy} onClick={() => run(() => supportApi.assign(ticketId))}>
                  Assign to me
                </Button>
              )}
              {t.status !== 'RESOLVED' && (
                <Button variant="navy" icon={<CheckCheck className="size-4" aria-hidden />} disabled={busy} onClick={() => run(() => supportApi.resolve(ticketId))}>
                  Resolve
                </Button>
              )}
            </>
          )
        }
      />
      {actionError && <Callout tone="danger" className="mb-5">{actionError}</Callout>}
      <DetailGrid
        main={
          <Card>
            <CardHeader title="Conversation" />
            <ol className="mb-5 flex flex-col gap-3">
              {(thread.data?.messages ?? []).map((m) =>
                m.authorKind === 'SYSTEM' ? (
                  <li key={m.id} className="text-center text-xs text-subtle">{m.body} · {formatDateTime(m.createdAt)}</li>
                ) : (
                  <li key={m.id} className={m.authorKind === 'STAFF' ? 'ml-8 rounded-lg bg-action-tint p-3' : 'mr-8 rounded-lg bg-neutral-tint p-3'}>
                    <p className="mb-1 text-xs font-bold text-muted">{m.authorKind === 'STAFF' ? 'Staff' : 'Customer'} · {formatDateTime(m.createdAt)}</p>
                    <p className="text-sm whitespace-pre-wrap text-ink">{m.body}</p>
                  </li>
                ),
              )}
            </ol>
            {closed ? (
              <Callout tone="info">The customer closed this ticket.</Callout>
            ) : (
              <form onSubmit={reply} className="flex flex-col gap-3">
                <Textarea aria-label="Reply" placeholder="Write a reply to the customer" value={body} onChange={(e) => setBody(e.target.value)} maxLength={5000} />
                <div>
                  <Button type="submit" loading={busy} disabled={!body.trim()}>Send reply</Button>
                </div>
              </form>
            )}
          </Card>
        }
        side={
          <Card>
            <CardHeader title="Details" />
            {t ? (
              <KeyValueList
                items={[
                  { label: 'Status', value: <StatusBadge status={t.status} /> },
                  { label: 'Category', value: humanize(t.category) },
                  { label: 'Customer', value: <MonoRef value={t.partyId} /> },
                  { label: 'Assigned', value: t.assignee ? <MonoRef value={t.assignee} /> : 'Unassigned' },
                  ...(t.transactionRef ? [{ label: 'Transaction', value: <MonoRef value={t.transactionRef} /> }] : []),
                  { label: 'Opened', value: formatDateTime(t.createdAt) },
                ]}
              />
            ) : (
              <Skeleton className="h-24" />
            )}
          </Card>
        }
      />
    </>
  );
}
