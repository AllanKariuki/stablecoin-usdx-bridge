import { useState } from 'react';
import { Store } from 'lucide-react';
import { apiErrorMessage } from '@damp/web-shared/api';
import { FEE_TIERS, merchantsApi, type FeeTier, type Merchant, type MerchantStatus } from '@damp/web-shared/api/merchants';
import { formatDate, formatDateTime, humanize, useAsync } from '@damp/web-shared/lib';
import { Button, Callout, Card, ConfirmDialog, DataTable, PageHeader, Segmented, Select, StatusBadge } from '@damp/web-shared/ui';
import { ListToolbar } from '../../components/ListToolbar';
import { PAGE_SIZES, useSearch } from '../../list';

type Action = { kind: 'approve' | 'reject' | 'suspend'; merchant: Merchant };

/** Merchant applications from companies (and the live directory): approve, reject with a note, suspend. */
export default function MerchantReview() {
  const [status, setStatus] = useState<MerchantStatus>('PENDING');
  const review = useAsync(() => merchantsApi.review(status), [status]);
  const merchants = { ...review, data: review.data?.merchants };
  const places = review.data?.foundingPlaces;
  const search = useSearch(merchants.data, (m) => [m.name, m.category, m.currency]);
  const [action, setAction] = useState<Action | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (a: Action, note: string) => {
    try {
      if (a.kind === 'approve') await merchantsApi.approve(a.merchant.id);
      else if (a.kind === 'reject') await merchantsApi.reject(a.merchant.id, note);
      else await merchantsApi.suspend(a.merchant.id, note);
    } catch (err) {
      throw new Error(apiErrorMessage(err));
    }
    merchants.reload();
  };

  // What a company pays on its receipts. Founding places are limited, so the server can refuse (409).
  const setTier = async (m: Merchant, tier: FeeTier) => {
    setError(null);
    try {
      await merchantsApi.setTier(m.id, tier);
      review.reload();
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  };

  return (
    <>
      <PageHeader eyebrow="Operations" title="Merchants" description="Approve companies that applied to accept payments, and suspend merchants that should no longer be payable." />
      {error && <Callout tone="danger">{error}</Callout>}
      <Card className="reveal">
        <ListToolbar search={{ value: search.query, onChange: search.setQuery, placeholder: 'Search name, category or currency' }}>
          <Segmented
            label="Merchant status"
            value={status}
            onChange={(s) => {
              setError(null);
              setStatus(s);
            }}
            options={[
              { value: 'PENDING', label: 'Pending' },
              { value: 'APPROVED', label: 'Approved' },
              { value: 'REJECTED', label: 'Rejected' },
              { value: 'SUSPENDED', label: 'Suspended' },
            ]}
          />
        </ListToolbar>
        {places && (
          <p className="px-1 pb-3 text-sm text-muted">
            {places.used} of {places.max} founding places used
          </p>
        )}
        <DataTable
          caption="Merchants"
          rows={search.filtered}
          pageSize={10}
          pageSizeOptions={PAGE_SIZES}
          resetKey={`${status}|${search.query}`}
          loading={merchants.loading}
          error={merchants.error ? apiErrorMessage(merchants.error) : undefined}
          onRetry={merchants.reload}
          rowKey={(m) => m.id}
          empty={{ icon: <Store className="size-6" aria-hidden />, title: 'No merchants', body: 'Nothing is in this state.' }}
          columns={[
            { key: 'name', header: 'Merchant', render: (m) => <span className="font-semibold text-ink">{m.name}</span> },
            { key: 'cat', header: 'Category', hideOnMobile: true, render: (m) => humanize(m.category) },
            { key: 'ccy', header: 'Currency', hideOnMobile: true, render: (m) => m.currency },
            { key: 'applied', header: 'Applied', hideOnMobile: true, render: (m) => <span className="text-[13px] text-muted">{formatDateTime(m.createdAt)}</span> },
            { key: 'status', header: 'Status', render: (m) => <StatusBadge status={m.status} /> },
            {
              key: 'tier',
              header: 'Fee tier',
              hideOnMobile: true,
              render: (m) =>
                m.settlementKind === 'WALLET' && m.feeTier ? (
                  <div className="flex flex-col gap-1">
                    <Select aria-label={`Fee tier for ${m.name}`} value={m.feeTier} onChange={(e) => setTier(m, e.target.value as FeeTier)}>
                      {FEE_TIERS.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </Select>
                    {m.feeTier === 'FOUNDING' && m.foundingUntil && <span className="text-[12px] text-muted">free until {formatDate(m.foundingUntil)}</span>}
                  </div>
                ) : (
                  <span className="text-muted">—</span>
                ),
            },
            {
              key: 'actions',
              header: <span className="sr-only">Actions</span>,
              align: 'right',
              render: (m) => (
                <div className="flex justify-end gap-1">
                  {(m.status === 'PENDING' || m.status === 'SUSPENDED') && (
                    <Button size="sm" onClick={() => setAction({ kind: 'approve', merchant: m })}>
                      Approve
                    </Button>
                  )}
                  {m.status === 'PENDING' && (
                    <Button size="sm" variant="ghost" onClick={() => setAction({ kind: 'reject', merchant: m })}>
                      Reject
                    </Button>
                  )}
                  {m.status === 'APPROVED' && (
                    <Button size="sm" variant="ghost" onClick={() => setAction({ kind: 'suspend', merchant: m })}>
                      Suspend
                    </Button>
                  )}
                </div>
              ),
            },
          ]}
        />
      </Card>

      <ConfirmDialog
        open={action !== null}
        onClose={() => setAction(null)}
        title={action ? `${humanize(action.kind)} ${action.merchant.name}?` : ''}
        confirmLabel={action ? humanize(action.kind) : 'Confirm'}
        variant={action?.kind === 'approve' ? 'primary' : 'warn'}
        requireReason={action?.kind !== 'approve'}
        reasonLabel="Note to the merchant"
        consequence={action?.kind === 'approve' ? 'The merchant appears in the directory and customers can pay it.' : action?.kind === 'reject' ? 'The application is closed. The note is shown to the applicant.' : 'Customers can no longer pay this merchant; scheduled payments to it will fail.'}
        onConfirm={(note) => run(action!, note)}
      />
    </>
  );
}
