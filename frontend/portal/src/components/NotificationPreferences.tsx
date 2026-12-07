import { useState } from 'react';
import { apiErrorMessage } from '@damp/web-shared/api';
import { NOTIFICATION_EVENTS, notificationsApi, type NotificationChannel } from '@damp/web-shared/api/notifications';
import { useAsync } from '@damp/web-shared/lib';
import { Callout, Card, CardHeader, ErrorState, SkeletonRows } from '@damp/web-shared/ui';

const CHANNELS: Array<{ channel: NotificationChannel; label: string }> = [
  { channel: 'IN_APP', label: 'In app' },
  { channel: 'EMAIL', label: 'Email' },
];

export default function NotificationPreferences() {
  const prefs = useAsync(() => notificationsApi.preferences(), []);
  const [error, setError] = useState<string | null>(null);
  // The service stores overrides only; anything absent is enabled.
  const enabled = (event: string, channel: string) => prefs.data?.overrides.find((p) => p.event === event && p.channel === channel)?.enabled ?? true;
  const mandatory = (event: string, channel: string) => prefs.data?.mandatory.some((m) => m.event === event && m.channel === channel) ?? false;

  const toggle = async (event: string, channel: NotificationChannel, value: boolean) => {
    setError(null);
    prefs.setData((prev) => ({ mandatory: [], ...prev, overrides: [...(prev?.overrides ?? []).filter((p) => !(p.event === event && p.channel === channel)), { event, channel, enabled: value }] }));
    try {
      await notificationsApi.setPreference({ event, channel, enabled: value });
    } catch (err) {
      setError(apiErrorMessage(err));
      prefs.reload();
    }
  };

  return (
    <Card className="reveal">
      <CardHeader title="Preferences" description="Choose how you hear about each event." />
      {prefs.loading ? (
        <SkeletonRows rows={4} />
      ) : prefs.error ? (
        <ErrorState message={apiErrorMessage(prefs.error)} onRetry={prefs.reload} />
      ) : (
        <div className="flex flex-col divide-y divide-line">
          {NOTIFICATION_EVENTS.map((e) => (
            <fieldset key={e.event} className="m-0 border-0 px-0 py-3">
              <legend className="text-sm font-semibold text-ink">{e.label}</legend>
              <p className="mb-2 text-xs text-muted">{e.description}</p>
              <div className="flex gap-4">
                {CHANNELS.map((c) => (
                  <label key={c.channel} className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-neutral-ink">
                    <input type="checkbox" className="size-4 accent-[#1463d6]" checked={mandatory(e.event, c.channel) || enabled(e.event, c.channel)} disabled={mandatory(e.event, c.channel)} onChange={(ev) => void toggle(e.event, c.channel, ev.target.checked)} />
                    {c.label}
                    {mandatory(e.event, c.channel) && <span className="text-xs text-muted">Always on</span>}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
      )}
      {error && <Callout tone="danger" className="mt-3">{error}</Callout>}
    </Card>
  );
}
