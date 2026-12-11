import { useState, type FormEvent } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { HOLDS_DOLLARS_OPTIONS, joinWaitlist, type HoldsDollars } from '@damp/web-shared/api/launch';
import { Button, Callout, Checkbox, Field, Input, Select } from '@damp/web-shared/ui';

// Mirrors services/notifications' waitlist rules, which stay the real gate.
const KE_PHONE = /^(?:\+?254|0)[71]\d{8}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function WaitlistForm() {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [holds, setHolds] = useState<HoldsDollars | ''>('');
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!name.trim() || name.trim().length > 80) next.name = 'Enter your name (up to 80 characters).';
    if (!phone.trim() && !email.trim()) next.contact = 'Give a phone number or an email so we can reach you.';
    if (phone.trim() && !KE_PHONE.test(phone.replace(/[\s-]/g, ''))) next.phone = 'Use a Kenyan mobile number, like 0712 345 678.';
    if (email.trim() && !EMAIL.test(email.trim())) next.email = 'That email doesn’t look right.';
    if (!holds) next.holds = 'Choose one.';
    if (!consent) next.consent = 'We need your OK to message you.';
    setErrors(next);
    if (Object.keys(next).length > 0 || !holds) return;

    setSubmitting(true);
    setFailure(null);
    try {
      await joinWaitlist({
        name: name.trim(),
        phone: phone.trim() || undefined,
        email: email.trim() || undefined,
        holdsDollars: holds,
        source: new URLSearchParams(window.location.search).get('utm_source') ?? undefined,
        consent,
        website,
      });
      setDone(true);
    } catch (err) {
      setFailure(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <div role="status" className="flex items-start gap-3">
        <CheckCircle2 className="mt-0.5 size-6 shrink-0 text-action" aria-hidden />
        <p className="m-0 text-[15px] leading-relaxed">You’re on the list. We’ll message you when we open — only after our licence is granted.</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Field label="Your name" error={errors.name}>
        <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
      </Field>
      <Field label="Phone" optional error={errors.phone ?? errors.contact}>
        <Input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="0712 345 678" />
      </Field>
      <Field label="Email" optional error={errors.email}>
        <Input value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="email" />
      </Field>
      <Field label="Do you already hold or buy dollars?" error={errors.holds}>
        <Select value={holds} onChange={(e) => setHolds(e.target.value as HoldsDollars)}>
          <option value="">Choose one</option>
          {HOLDS_DOLLARS_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      </Field>
      {/* Honeypot: off-screen and out of the tab order and the accessibility tree; only bots fill it. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Website
          <input name="website" value={website} onChange={(e) => setWebsite(e.target.value)} tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <div className="flex flex-col gap-1.5">
        <Checkbox checked={consent} onChange={(e) => setConsent(e.target.checked)} label="Message me when DAMP opens" />
        {errors.consent && (
          <p role="alert" className="m-0 text-xs font-semibold text-warn-ink">
            {errors.consent}
          </p>
        )}
        <p className="m-0 text-xs text-muted">We use your details only to tell you when DAMP opens. We never sell them.</p>
      </div>
      {failure && <Callout tone="warn">{failure}</Callout>}
      <Button type="submit" loading={submitting}>
        Join the waitlist
      </Button>
    </form>
  );
}
