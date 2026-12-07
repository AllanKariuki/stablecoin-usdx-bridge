import { useState } from 'react';
import { Link } from 'react-router-dom';
import { type Invoice } from '@damp/web-shared/api/payments';
import { useAuth } from '@damp/web-shared/auth';
import { Card, CardHeader, KeyValueList, PageHeader, SkeletonRows } from '@damp/web-shared/ui';
import RequestForm, { RequestShare } from '../components/RequestForm';
import { useWallets } from '../hooks/useWallets';

/** How to get paid: your email handle, where the money lands, and a one-off request link or QR. */
export default function ReceivePage() {
  const { user } = useAuth();
  const wallets = useWallets();
  const [request, setRequest] = useState<Invoice | null>(null);

  return (
    <>
      <PageHeader eyebrow="Receive" title="Get paid" description="DAMP users can send to you by email. Anyone else can pay a link or QR code." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Your pay handle" description="DAMP users can send to you by email." />
          <p className="font-mono text-lg font-semibold text-navy">{user?.email || '—'}</p>
          <h3 className="mt-6 mb-2 text-sm font-semibold text-navy">Wallets that receive</h3>
          {wallets.loading ? (
            <SkeletonRows rows={2} />
          ) : (
            <KeyValueList items={(wallets.data ?? []).map((w) => ({ label: w.label || 'Wallet', value: w.currency }))} />
          )}
          <p className="mt-4 text-xs text-muted">
            Payments land in the wallet that matches the currency. <Link to="/wallets" className="underline">Manage wallets</Link>
          </p>
        </Card>
        <Card>
          <CardHeader title="Request an amount" description="Creates a link and QR code anyone can pay." />
          {request ? (
            <div className="flex flex-col gap-4">
              <RequestShare request={request} />
              <button type="button" className="self-start text-sm font-semibold text-action underline" onClick={() => setRequest(null)}>
                New request
              </button>
            </div>
          ) : (
            <RequestForm withPayer={false} onCreated={setRequest} />
          )}
        </Card>
      </div>
    </>
  );
}
