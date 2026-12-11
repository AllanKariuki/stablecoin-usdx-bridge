import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiErrorMessage } from '@damp/web-shared/api';
import { supportApi, TICKET_CATEGORIES, type TicketCategory } from '@damp/web-shared/api/support';
import { Button, Callout, Card, CardHeader, Field, Input, Select, Textarea } from '@damp/web-shared/ui';

export default function ContactTab() {
  const navigate = useNavigate();
  const [category, setCategory] = useState<TicketCategory>('PAYMENT');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [transactionRef, setTransactionRef] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const ticket = await supportApi.createTicket({ category, subject, body, transactionRef: transactionRef.trim() || undefined });
      navigate(`/help/tickets/${encodeURIComponent(ticket.id)}`);
    } catch (err) {
      setError(apiErrorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Card className="max-w-2xl">
      <CardHeader title="Contact us" description="Tell us what happened. A member of our team will reply here and by email." />
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="What is this about?">
          <Select value={category} onChange={(e) => setCategory(e.target.value as TicketCategory)}>
            {TICKET_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </Select>
        </Field>
        <Field label="Subject">
          <Input value={subject} onChange={(e) => setSubject(e.target.value)} minLength={3} maxLength={120} required />
        </Field>
        <Field label="Message">
          <Textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={5000} required />
        </Field>
        <Field label="Transaction reference" optional hint="Found on the receipt of the payment you are asking about.">
          <Input value={transactionRef} onChange={(e) => setTransactionRef(e.target.value)} maxLength={120} />
        </Field>
        {error && <Callout tone="danger">{error}</Callout>}
        <div>
          <Button type="submit" loading={busy}>Send message</Button>
        </div>
      </form>
    </Card>
  );
}
