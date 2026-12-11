import { useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { apiErrorMessage } from '@damp/web-shared/api';
import { supportApi } from '@damp/web-shared/api/support';
import { formatDateTime, useAsync } from '@damp/web-shared/lib';
import { Button, Callout, Card, CardHeader, ConfirmDialog, ErrorState, LinkButton, SkeletonRows, StatusBadge, Textarea } from '@damp/web-shared/ui';

export default function TicketThreadPage() {
  const { ticketId = '' } = useParams();
  const thread = useAsync(() => supportApi.ticket(ticketId), [ticketId]);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);

  if (thread.error) return <ErrorState message={apiErrorMessage(thread.error)} onRetry={thread.reload} />;
  if (!thread.data) return <SkeletonRows rows={4} />;
  const { ticket, messages } = thread.data;
  const closed = ticket.status === 'CLOSED';

  const send = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await supportApi.reply(ticketId, body);
      setBody('');
      thread.reload();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="max-w-3xl">
      <CardHeader
        title={ticket.subject}
        description={ticket.transactionRef ? `Reference ${ticket.transactionRef}` : undefined}
        actions={
          <div className="flex items-center gap-2">
            <StatusBadge status={ticket.status} />
            {!closed && <Button variant="secondary" size="sm" onClick={() => setClosing(true)}>Close ticket</Button>}
            <LinkButton to="/help/tickets" variant="ghost" size="sm">All tickets</LinkButton>
          </div>
        }
      />
      <ol className="mb-5 flex flex-col gap-3">
        {messages.map((m) =>
          m.authorKind === 'SYSTEM' ? (
            <li key={m.id} className="text-center text-xs text-subtle">{m.body} · {formatDateTime(m.createdAt)}</li>
          ) : (
            <li key={m.id} className={m.authorKind === 'CUSTOMER' ? 'ml-8 rounded-lg bg-action-tint p-3' : 'mr-8 rounded-lg bg-neutral-tint p-3'}>
              <p className="mb-1 text-xs font-bold text-muted">{m.authorKind === 'CUSTOMER' ? 'You' : 'Support'} · {formatDateTime(m.createdAt)}</p>
              <p className="text-sm whitespace-pre-wrap text-ink">{m.body}</p>
            </li>
          ),
        )}
      </ol>
      {closed && <Callout tone="info" className="mb-3">This ticket is closed. Open a new one from Contact us if you need more help.</Callout>}
      <form onSubmit={send} className="flex flex-col gap-3">
        <Textarea aria-label="Reply" placeholder="Write a reply" value={body} onChange={(e) => setBody(e.target.value)} maxLength={5000} required disabled={closed} />
        {error && <Callout tone="danger">{error}</Callout>}
        <div>
          <Button type="submit" loading={busy} disabled={closed}>Send reply</Button>
        </div>
      </form>
      <ConfirmDialog
        open={closing}
        onClose={() => setClosing(false)}
        title="Close this ticket?"
        consequence="A closed ticket cannot be reopened or replied to."
        confirmLabel="Close ticket"
        onConfirm={async () => {
          await supportApi.close(ticketId);
          setClosing(false);
          thread.reload();
        }}
      />
    </Card>
  );
}
