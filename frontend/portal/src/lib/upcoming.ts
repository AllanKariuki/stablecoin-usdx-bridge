import type { Invoice, ScheduledPayment } from '@damp/web-shared/api/payments';

const DAY = 86_400_000;

export interface UpcomingItem {
  id: string;
  kind: 'scheduled' | 'invoice' | 'request';
  title: string;
  amount: string;
  at: string | null;
  to: string;
}

/** Active schedules and open payer invoices/requests, soonest first (undated last). */
export function upcomingItems(scheduled: ScheduledPayment[], invoices: Invoice[]): UpcomingItem[] {
  const items: UpcomingItem[] = [
    ...scheduled
      .filter((s) => s.status.toUpperCase() === 'ACTIVE')
      .map((s): UpcomingItem => ({ id: `s-${s.id}`, kind: 'scheduled', title: s.description || 'Scheduled payment', amount: s.amount.display, at: s.nextRunAt, to: '/payments/scheduled' })),
    ...invoices
      .filter((i) => i.status.toUpperCase() === 'OPEN')
      .map((i): UpcomingItem => {
        const request = i.kind === 'REQUEST';
        return { id: `i-${i.id}`, kind: request ? 'request' : 'invoice', title: i.description || (request ? `Request ${i.number}` : `Invoice ${i.number}`), amount: i.amount.display, at: i.dueDate ?? i.expiresAt ?? null, to: request ? '/requests' : '/payments/invoices' };
      }),
  ];
  return items.sort((a, b) => (a.at ?? '9999').localeCompare(b.at ?? '9999'));
}

/** Count for the KPI tile: schedules due within 7 days plus every open invoice/request; sublabel is the next due date. */
export function upcomingSummary(items: UpcomingItem[], now = new Date()) {
  const soon = now.getTime() + 7 * DAY;
  const counted = items.filter((i) => i.kind !== 'scheduled' || (i.at && new Date(i.at).getTime() <= soon));
  return { count: counted.length, next: counted.find((i) => i.at)?.at ?? null };
}
