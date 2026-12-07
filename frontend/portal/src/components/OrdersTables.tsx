import { useState } from 'react';
import { apiErrorMessage, ordersApi, type Order } from '@damp/web-shared/api';
import { formatDateTime, humanize } from '@damp/web-shared/lib';
import { Button, Card, CardHeader, ConfirmDialog, DataTable, StatusBadge, toast } from '@damp/web-shared/ui';

const rateText = (o: Order, rate: string) => `${rate} ${o.toCurrency}/${o.fromCurrency}`;

/** The party's open orders with Cancel (behind a confirm), and the closed ones with what they filled at. */
export default function OrdersTables({ open, closed, loading, error, onRetry, onChanged }: {
  open: Order[] | undefined;
  closed: Order[] | undefined;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  onChanged: () => void;
}) {
  const [cancelling, setCancelling] = useState<Order | null>(null);
  const errorText = error ? apiErrorMessage(error) : undefined;

  return (
    <>
      <Card>
        <CardHeader title="Open orders" description="The funds for each are held until it fills, is cancelled or expires." />
        <DataTable
          caption="Open orders"
          rows={open}
          loading={loading}
          error={errorText}
          onRetry={onRetry}
          rowKey={(o) => o.id}
          empty={{ title: 'No open orders', body: 'Place a limit or stop order from an asset page.' }}
          columns={[
            { key: 'order', header: 'Order', render: (o) => <span className="font-medium text-ink">{humanize(o.type)} · sell {o.amount} {o.fromCurrency} for {o.toCurrency}</span> },
            { key: 'trigger', header: 'Trigger', align: 'right', render: (o) => <span className="font-mono text-[12.5px]">{rateText(o, o.triggerRate)}</span> },
            { key: 'expires', header: 'Expires', hideOnMobile: true, render: (o) => <span className="text-muted">{o.expiresAt ? formatDateTime(o.expiresAt) : 'Good till cancelled'}</span> },
            { key: 'act', header: '', align: 'right', render: (o) => <Button variant="secondary" size="sm" onClick={() => setCancelling(o)}>Cancel</Button> },
          ]}
        />
      </Card>
      <Card>
        <CardHeader title="Order history" description="Filled, cancelled, expired and failed orders." />
        <DataTable
          caption="Order history"
          rows={closed}
          loading={loading}
          error={errorText}
          onRetry={onRetry}
          rowKey={(o) => o.id}
          pageSize={10}
          empty={{ title: 'No past orders yet' }}
          columns={[
            { key: 'date', header: 'Placed', render: (o) => <span className="whitespace-nowrap text-muted">{formatDateTime(o.createdAt)}</span> },
            { key: 'order', header: 'Order', render: (o) => <span className="font-medium text-ink">{humanize(o.type)} · {o.amount} {o.fromCurrency} to {o.toCurrency}</span> },
            { key: 'status', header: 'Status', render: (o) => <StatusBadge status={o.status} label={o.status === 'FAILED' && o.failureReason ? `Failed · ${humanize(o.failureReason)}` : undefined} /> },
            { key: 'rate', header: 'Filled at', align: 'right', hideOnMobile: true, render: (o) => <span className="font-mono text-[12.5px]">{o.filledRate ? rateText(o, o.filledRate) : '—'}</span> },
            { key: 'net', header: 'Received', align: 'right', render: (o) => <span className="font-mono text-[12.5px]">{o.filledNet ? `${o.filledNet} ${o.toCurrency}` : '—'}</span> },
          ]}
        />
      </Card>

      <ConfirmDialog
        open={cancelling !== null}
        onClose={() => setCancelling(null)}
        title="Cancel this order?"
        confirmLabel="Cancel order"
        variant="warn"
        consequence={`The ${cancelling?.amount ?? ''} ${cancelling?.fromCurrency ?? ''} held for it goes back to your balance.`}
        onConfirm={async () => {
          try {
            await ordersApi.cancel(cancelling!.id);
          } catch (err) {
            throw new Error(apiErrorMessage(err));
          }
          toast('Order cancelled.');
          onChanged();
        }}
      />
    </>
  );
}
