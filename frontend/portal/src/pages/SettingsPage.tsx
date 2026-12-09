import { useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { ExternalLink, KeyRound, Plus, Webhook } from 'lucide-react';
import { apiErrorMessage } from '@damp/web-shared/api';
import { featureEnabled } from '@damp/web-shared';
import { accountApi, LOCALES } from '@damp/web-shared/api/account';
import { NOTIFICATION_EVENTS, notificationsApi } from '@damp/web-shared/api/notifications';
import { accountConsoleUrl, ROLE_LABELS, useAuth } from '@damp/web-shared/auth';
import { formatDateTime, useAsync } from '@damp/web-shared/lib';
import { NotFoundPage } from '@damp/web-shared/pages';
import { Badge, Button, buttonClass, Callout, Card, CardHeader, Checkbox, ConfirmDialog, DataTable, Field, Input, KeyValueList, Modal, MonoRef, NavTabs, PageHeader, Select } from '@damp/web-shared/ui';
import NotificationPreferences from '../components/NotificationPreferences';
import { setShowCryptoCache } from '../hooks/useShowCrypto';
import { CURRENCY_META } from '../lib/currency';
import BankAccountsTab from './payments/BankAccountsTab';

export default function SettingsPage() {
  const { can } = useAuth();
  const webhooks = can('notifications:webhooks:manage');
  return (
    <>
      <PageHeader eyebrow="Settings" title="Settings" description="Your profile, preferences, security and payment connections." />
      <NavTabs
        tabs={[
          { to: '/settings', label: 'Profile', end: true },
          { to: '/settings/notifications', label: 'Notifications' },
          { to: '/settings/security', label: 'Security' },
          { to: '/settings/payment-methods', label: 'Payment methods' },
          ...(webhooks ? [{ to: '/settings/webhooks', label: 'Webhooks' }] : []),
        ]}
      />
      <Routes>
        <Route index element={<ProfileTab />} />
        <Route path="notifications" element={<NotificationPreferences />} />
        <Route path="security" element={<SecurityTab />} />
        <Route path="payment-methods" element={<BankAccountsTab />} />
        <Route path="webhooks" element={webhooks ? <Webhooks /> : <Navigate to="/settings" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  );
}

function ProfileTab() {
  const { user } = useAuth();
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader title="Profile" description="From your sign-in account." />
        <KeyValueList
          items={[
            { label: 'Name', value: user?.name ?? '—' },
            { label: 'Email', value: user?.email || '—' },
            { label: 'Account type', value: <span className="inline-flex gap-1">{user?.roles.map((r) => <Badge key={r} tone="info">{ROLE_LABELS[r]}</Badge>)}</span> },
            ...(user?.orgId ? [{ label: 'Organisation', value: <MonoRef value={user.orgId} /> }] : []),
            { label: 'User reference', value: <MonoRef value={user?.id ?? ''} /> },
          ]}
        />
      </Card>
      <PreferencesCard />
    </div>
  );
}

function PreferencesCard() {
  const prefs = useAsync(() => accountApi.preferences(), []);
  const [draft, setDraft] = useState<{ displayCurrency?: string; locale?: string; showCrypto?: boolean }>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const current = { displayCurrency: draft.displayCurrency ?? prefs.data?.displayCurrency ?? 'USD', locale: draft.locale ?? prefs.data?.locale ?? 'en-KE', showCrypto: draft.showCrypto ?? prefs.data?.showCrypto ?? false };

  const save = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const saved = await accountApi.setPreferences(current);
      prefs.setData(saved);
      setShowCryptoCache(saved.showCrypto);
      setDraft({});
      setMessage({ tone: 'success', text: 'Preferences saved.' });
    } catch (err) {
      setMessage({ tone: 'danger', text: apiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="reveal">
      <CardHeader title="Preferences" description="Your dashboard totals are shown in the display currency." />
      <div className="flex flex-col gap-4">
        <Field label="Display currency">
          <Select value={current.displayCurrency} onChange={(e) => setDraft((d) => ({ ...d, displayCurrency: e.target.value }))} disabled={prefs.loading}>
            {Object.entries(CURRENCY_META).map(([code, meta]) => (
              <option key={code} value={code}>{code} — {meta.name}</option>
            ))}
          </Select>
        </Field>
        <Field label="Language and region">
          <Select value={current.locale} onChange={(e) => setDraft((d) => ({ ...d, locale: e.target.value }))} disabled={prefs.loading}>
            {LOCALES.map((l) => (
              <option key={l.value} value={l.value}>{l.label}</option>
            ))}
          </Select>
        </Field>
        {featureEnabled('crypto') && (
          <div className="flex flex-col gap-1">
            <Checkbox
              checked={current.showCrypto}
              onChange={(e) => setDraft((d) => ({ ...d, showCrypto: e.target.checked }))}
              disabled={prefs.loading}
              label="Show crypto (BTC, ETH, SOL, USDT)"
            />
            <p className="m-0 text-sm text-muted">Off by default, so shillings and dollars come first. Crypto you already hold always shows.</p>
          </div>
        )}
        {message && <Callout tone={message.tone}>{message.text}</Callout>}
        <Button className="w-fit" onClick={save} loading={busy} disabled={prefs.loading || !!prefs.error}>
          Save preferences
        </Button>
      </div>
    </Card>
  );
}

function SecurityTab() {
  const security = useAsync(() => accountApi.security(), []);
  const [revoking, setRevoking] = useState<string | null>(null);
  return (
    <div className="grid gap-5">
      <Card>
        <CardHeader title="Sign-in security" description="Password and two-step sign-in are managed on your DAMP account page." />
        <div className="flex flex-col gap-3">
          <KeyValueList
            items={[
              { label: 'Two-step sign-in', value: security.data ? <Badge tone={security.data.twoFactorEnabled ? 'cyan' : 'warn'}>{security.data.twoFactorEnabled ? 'On' : 'Off'}</Badge> : '—' },
              { label: 'Email', value: security.data ? <Badge tone={security.data.emailVerified ? 'cyan' : 'warn'}>{security.data.emailVerified ? 'Verified' : 'Not verified'}</Badge> : '—' },
            ]}
          />
          <Callout tone="info">We never ask for your password inside the app. If a page here does, it isn’t us.</Callout>
          <a href={accountConsoleUrl()} target="_blank" rel="noreferrer" className={buttonClass('secondary', 'md', 'w-fit no-underline')}>
            <KeyRound className="size-4" aria-hidden />
            Manage password and two-step sign-in
            <ExternalLink className="size-3.5" aria-hidden />
          </a>
        </div>
      </Card>
      <Card className="reveal">
        <CardHeader title="Active sessions" description="Places you’re signed in. One of these is this browser; sign out of any you don’t recognise." />
        <DataTable
          caption="Active sessions"
          rows={security.data?.sessions}
          loading={security.loading}
          error={security.error ? apiErrorMessage(security.error) : undefined}
          onRetry={security.reload}
          rowKey={(s) => s.id}
          empty={{ title: 'No active sessions', body: 'You’re not signed in anywhere else.' }}
          columns={[
            { key: 'ip', header: 'IP address', render: (s) => <span className="font-mono text-[13px] text-navy">{s.ipAddress}</span> },
            { key: 'clients', header: 'Signed in to', hideOnMobile: true, render: (s) => <span className="text-[13px] text-muted">{s.clients.join(', ') || '—'}</span> },
            { key: 'started', header: 'Started', hideOnMobile: true, render: (s) => <span className="text-muted">{formatDateTime(s.started)}</span> },
            { key: 'last', header: 'Last active', render: (s) => <span className="text-muted">{formatDateTime(s.lastAccess)}</span> },
            {
              key: 'revoke',
              header: <span className="sr-only">Actions</span>,
              align: 'right',
              render: (s) => (
                <Button size="sm" variant="ghost" onClick={() => setRevoking(s.id)}>
                  Sign out
                </Button>
              ),
            },
          ]}
        />
      </Card>
      <ConfirmDialog
        open={revoking !== null}
        onClose={() => setRevoking(null)}
        title="Sign out of this session?"
        confirmLabel="Sign out"
        variant="warn"
        consequence="Whoever is using it will be signed out. If it’s this browser, you’ll need to sign in again."
        onConfirm={async () => {
          try {
            await accountApi.revokeSession(revoking!);
          } catch (err) {
            throw new Error(apiErrorMessage(err));
          }
          security.reload();
        }}
      />
    </div>
  );
}

function Webhooks() {
  const hooks = useAsync(() => notificationsApi.webhooks(), []);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  return (
    <Card className="reveal">
      <CardHeader
        title="Webhooks"
        description="Have DAMP call your server when events happen. Requests are signed with X-DAMP-Signature."
        actions={
          <Button icon={<Plus className="size-4" aria-hidden />} onClick={() => setAdding(true)}>
            Add endpoint
          </Button>
        }
      />
      <DataTable
        caption="Webhook endpoints"
        rows={hooks.data}
        loading={hooks.loading}
        error={hooks.error ? apiErrorMessage(hooks.error) : undefined}
        onRetry={hooks.reload}
        rowKey={(h) => h.id}
        empty={{ title: 'No endpoints', body: 'Add an HTTPS URL to start receiving events.', icon: <Webhook className="size-6" aria-hidden /> }}
        columns={[
          { key: 'url', header: 'URL', render: (h) => <span className="break-all font-mono text-[13px] text-navy">{h.url}</span> },
          { key: 'events', header: 'Events', render: (h) => <span className="text-[13px] text-muted">{h.events.length ? h.events.join(', ') : 'All events'}</span> },
          { key: 'created', header: 'Added', hideOnMobile: true, render: (h) => <span className="text-muted">{formatDateTime(h.createdAt)}</span> },
          {
            key: 'del',
            header: <span className="sr-only">Actions</span>,
            align: 'right',
            render: (h) => (
              <Button size="sm" variant="ghost" onClick={() => setDeleting(h.id)}>
                Remove
              </Button>
            ),
          },
        ]}
      />
      <AddWebhookModal open={adding} onClose={() => setAdding(false)} onAdded={hooks.reload} />
      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="Remove this endpoint?"
        confirmLabel="Remove"
        variant="warn"
        consequence="DAMP stops sending events to it immediately."
        onConfirm={async () => {
          try {
            await notificationsApi.deleteWebhook(deleting!);
          } catch (err) {
            throw new Error(apiErrorMessage(err));
          }
          hooks.reload();
        }}
      />
    </Card>
  );
}

function AddWebhookModal({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: () => void }) {
  const [url, setUrl] = useState('');
  const [events, setEvents] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const close = () => {
    setUrl('');
    setEvents([]);
    setSecret(null);
    setError(null);
    onClose();
  };
  const submit = async () => {
    if (!/^https:\/\//.test(url) && !/^http:\/\/localhost/.test(url)) return setError('Use an https:// URL.');
    setBusy(true);
    setError(null);
    try {
      const created = await notificationsApi.createWebhook({ url, events });
      setSecret(created.secret);
      onAdded();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={busy ? () => undefined : close}
      title={secret ? 'Save your signing secret' : 'Add a webhook endpoint'}
      footer={
        secret ? (
          <Button onClick={close}>I’ve saved it</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={close} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={submit} loading={busy}>
              Add endpoint
            </Button>
          </>
        )
      }
    >
      {secret ? (
        <div className="flex flex-col gap-3">
          <Callout tone="warn" title="Shown once">This secret can’t be retrieved again. Store it where your server can read it.</Callout>
          <MonoRef value={secret} truncate={false} />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <Field label="Endpoint URL">
            <Input type="url" placeholder="https://example.com/damp/webhooks" value={url} onChange={(e) => setUrl(e.target.value.trim())} />
          </Field>
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className="mb-1 text-[13px] font-bold text-ink">Events (none selected = all)</legend>
            {NOTIFICATION_EVENTS.map((e) => (
              <Checkbox
                key={e.event}
                label={e.label}
                checked={events.includes(e.event)}
                onChange={(ev) => setEvents((prev) => (ev.target.checked ? [...prev, e.event] : prev.filter((x) => x !== e.event)))}
              />
            ))}
          </fieldset>
          {error && <Callout tone="danger">{error}</Callout>}
        </div>
      )}
    </Modal>
  );
}
