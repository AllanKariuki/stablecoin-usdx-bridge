import { useState } from 'react';
import { HandCoins, Plus } from 'lucide-react';
import { apiErrorMessage } from '@damp/web-shared/api';
import { paymentsApi, type Invoice } from '@damp/web-shared/api/payments';
import { Can } from '@damp/web-shared/auth';
import { formatDate, useAsync } from '@damp/web-shared/lib';
import { Button, Card, ConfirmDialog, DataTable, Modal, MoneyText, PageHeader, StatusBadge, Tabs } from '@damp/web-shared/ui';
import RequestForm, { RequestShare } from '../components/RequestForm';
import { useWallets } from '../hooks/useWallets';
import { PayInvoiceModal } from './payments/InvoicesTab';

/** Ask for money (sent) and answer requests addressed to you (received). */
export default function RequestsPage() {
  const [role, setRole] = useState<'issued' | 'payer'>('issued');
  const requests = useAsync(() => paymentsApi.invoices(role, 'REQUEST'), [role]);
  const wallets = useWallets();
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<Invoice | null>(null);
  const [sharing, setSharing] = useState<Invoice | null>(null);
  const [cancelling, setCancelling] = useState<Invoice | null>(null);
  const [paying, setPaying] = useState<Invoice | null>(null);
  const [declining, setDeclining] = useState<Invoice | null>(null);

  const closeCreate = () => {
    setCreating(false);
    setCreated(null);
  };

  return (
    <>
      <PageHeader
        eyebrow="Requests"
        title="Requests"
        description="Ask someone to pay you, or pay or decline a request sent to you."
        actions={
          <Can anyOf={['payments:write:own']}>
            <Button icon={<Plus className="size-4" aria-hidden />} onClick={() => setCreating(true)}>
              New request
            </Button>
          </Can>
        }
      />
      <Card>
      <Tabs
        value={role}
        onChange={setRole}
        tabs={[
          { value: 'issued', label: 'Sent' },
          { value: 'payer', label: 'Received' },
        ]}
      />
      <DataTable
        caption="Payment requests"
        rows={requests.data}
        loading={requests.loading}
        error={requests.error ? apiErrorMessage(requests.error) : undefined}
        onRetry={requests.reload}
        rowKey={(r) => r.id}
        empty={{
          title: role === 'issued' ? 'You haven’t sent any requests' : 'No requests to answer',
          body: role === 'issued' ? 'Create one and share its link or QR code.' : 'Requests sent to you will appear here.',
          icon: <HandCoins className="size-6" aria-hidden />,
        }}
        columns={[
          { key: 'no', header: 'Request', render: (r) => <span className="font-mono text-[13px] font-semibold text-navy">{r.number}</span> },
          { key: 'who', header: role === 'issued' ? 'From' : 'For', render: (r) => <span className="text-ink">{role === 'issued' ? r.payerEmail || 'Anyone with the link' : r.description || '—'}</span> },
          { key: 'exp', header: 'Expires', hideOnMobile: true, render: (r) => <span className="text-muted">{formatDate(r.expiresAt ?? null)}</span> },
          { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
          { key: 'amount', header: 'Amount', align: 'right', render: (r) => <MoneyText money={r.amount} /> },
          {
            key: 'actions',
            header: <span className="sr-only">Actions</span>,
            align: 'right',
            render: (r) =>
              r.status.toUpperCase() !== 'OPEN' ? null : (
                <Can anyOf={['payments:write:own']}>
                  {role === 'issued' ? (
                    <div className="flex justify-end gap-1">
                      {r.payLink && (
                        <>
                          <Button size="sm" variant="ghost" onClick={() => void navigator.clipboard?.writeText(r.payLink!)}>
                            Copy link
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setSharing(r)}>
                            QR
                          </Button>
                        </>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => setCancelling(r)}>
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setDeclining(r)}>
                        Decline
                      </Button>
                      <Button size="sm" onClick={() => setPaying(r)}>
                        Pay
                      </Button>
                    </div>
                  )}
                </Can>
              ),
          },
        ]}
      />

      <Modal open={creating} onClose={closeCreate} title={created ? `Request ${created.number} created` : 'New request'} footer={created ? <Button onClick={closeCreate}>Done</Button> : undefined}>
        {created ? (
          <RequestShare request={created} />
        ) : (
          <RequestForm
            withPayer
            onCreated={(r) => {
              setCreated(r);
              requests.reload();
            }}
          />
        )}
      </Modal>

      <Modal open={sharing !== null} onClose={() => setSharing(null)} title={`Request ${sharing?.number ?? ''}`} footer={<Button onClick={() => setSharing(null)}>Done</Button>}>
        {sharing && <RequestShare request={sharing} />}
      </Modal>

      <ConfirmDialog
        open={cancelling !== null}
        onClose={() => setCancelling(null)}
        title={`Cancel request ${cancelling?.number ?? ''}?`}
        confirmLabel="Cancel request"
        variant="warn"
        consequence="The link and QR code stop working and the request can no longer be paid. This can’t be undone."
        onConfirm={async () => {
          try {
            await paymentsApi.voidInvoice(cancelling!.id);
          } catch (err) {
            throw new Error(apiErrorMessage(err));
          }
          requests.reload();
        }}
      />

      <ConfirmDialog
        open={declining !== null}
        onClose={() => setDeclining(null)}
        title={`Decline request ${declining?.number ?? ''}?`}
        confirmLabel="Decline request"
        variant="warn"
        consequence="The sender is told you declined. No money moves."
        onConfirm={async () => {
          try {
            await paymentsApi.declineInvoice(declining!.id);
          } catch (err) {
            throw new Error(apiErrorMessage(err));
          }
          requests.reload();
        }}
      />

      <PayInvoiceModal invoice={paying} wallets={wallets.data ?? []} open={paying !== null} onClose={() => setPaying(null)} onPaid={requests.reload} />
      </Card>
    </>
  );
}
