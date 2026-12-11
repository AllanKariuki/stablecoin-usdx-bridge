import { useEffect, useState } from 'react';
import { CheckCircle2, Nfc, Printer, Store } from 'lucide-react';
import { apiErrorMessage, parseAmountInput } from '@damp/web-shared/api';
import { merchantsApi, type Charge, type Merchant } from '@damp/web-shared/api/merchants';
import { formatDateTime, useAsync } from '@damp/web-shared/lib';
import { AmountInput, Button, Callout, Card, DataTable, Field, Input, LinkButton, MoneyText, PageHeader, Select, StatusBadge, Tabs } from '@damp/web-shared/ui';
import QrCode from '../components/QrCode';
import ReceiptFee from '../components/ReceiptFee';
import { newNdefReader, nfcSupported } from '../lib/payCode';

type Tab = 'charge' | 'static' | 'recent';

/** A company's till: dynamic charges with a live QR, the static merchant QR, and recent charges. */
export default function PosPage() {
  const mine = useAsync<Merchant[]>(() => merchantsApi.mine(), []);
  const tills = (mine.data ?? []).filter((m) => m.status === 'APPROVED' && m.settlementKind === 'WALLET');
  const [merchantId, setMerchantId] = useState('');
  const [tab, setTab] = useState<Tab>('charge');
  const merchant = tills.find((m) => m.id === merchantId) ?? tills[0];

  return (
    <>
      <PageHeader eyebrow="Point of sale" title="Point of sale" description="Charge customers with a QR code or NFC sticker; the money lands in your settlement wallet." />
      {mine.error ? (
        <Callout tone="danger">{apiErrorMessage(mine.error)}</Callout>
      ) : mine.loading ? null : !merchant ? (
        <Card className="flex max-w-lg flex-col items-start gap-3">
          <Store className="size-6 text-subtle" aria-hidden />
          <p className="text-sm text-muted">You need an approved wallet merchant profile before you can take payments.</p>
          <LinkButton to="/bills" variant="secondary">
            Set up your merchant profile
          </LinkButton>
        </Card>
      ) : (
        <>
          {tills.length > 1 && (
            <Field label="Merchant" className="max-w-xs">
              <Select value={merchant.id} onChange={(e) => setMerchantId(e.target.value)}>
                {tills.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.currency})
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { value: 'charge', label: 'Charge' },
              { value: 'static', label: 'Static QR' },
              { value: 'recent', label: 'Recent charges' },
            ]}
          />
          {tab === 'charge' && <ChargeTab key={merchant.id} merchant={merchant} />}
          {tab === 'static' && <StaticTab merchant={merchant} />}
          {tab === 'recent' && <RecentTab merchant={merchant} />}
        </>
      )}
    </>
  );
}

const DONE = ['PAID', 'EXPIRED', 'VOID'];

function ChargeTab({ merchant }: { merchant: Merchant }) {
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [amountError, setAmountError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [charge, setCharge] = useState<Charge | null>(null);
  const [now, setNow] = useState(Date.now());

  const chargeId = charge?.id;
  const finished = !!charge && DONE.includes(charge.status);
  // Poll until the charge is PAID or EXPIRED; the cleanup stops it on unmount or reset.
  useEffect(() => {
    if (!chargeId || finished) return;
    const timer = window.setInterval(() => {
      merchantsApi.getCharge(merchant.id, chargeId).then(setCharge, () => undefined);
      setNow(Date.now());
    }, 2000);
    return () => window.clearInterval(timer);
  }, [merchant.id, chargeId, finished]);

  const create = async () => {
    const parsed = parseAmountInput(amount, 2);
    if (!parsed.ok) return setAmountError(parsed.error);
    setAmountError(undefined);
    setBusy(true);
    setError(null);
    try {
      setCharge(await merchantsApi.createCharge(merchant.id, { amount: parsed.value, description: description.trim() || undefined }));
      setNow(Date.now());
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setCharge(null);
    setAmount('');
    setDescription('');
  };

  if (!charge) {
    return (
      <Card className="flex max-w-lg flex-col gap-4">
        <Field label={`Amount (${merchant.currency})`} error={amountError}>
          <AmountInput currency={merchant.currency} value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="What it’s for" optional>
          <Input value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        {error && <Callout tone="danger">{error}</Callout>}
        <div>
          <Button size="lg" onClick={create} loading={busy}>
            Create charge
          </Button>
        </div>
      </Card>
    );
  }

  const left = Math.max(0, Math.round((new Date(charge.expiresAt ?? 0).getTime() - now) / 1000));
  return (
    <Card className="flex max-w-lg flex-col items-center gap-4 text-center" aria-live="polite">
      <MoneyText money={charge.amount} size="xl" className="text-navy" />
      {charge.status === 'PAID' ? (
        <div role="status" className="flex flex-col items-center gap-2">
          <CheckCircle2 className="size-14 text-cyan-ink" aria-hidden />
          <p className="text-xl font-extrabold text-navy">Paid</p>
        </div>
      ) : finished || left === 0 ? (
        <Callout tone="warn">This charge has expired. Create a new one.</Callout>
      ) : (
        <>
          {charge.payLink && <QrCode value={charge.payLink} alt={`QR code to pay ${charge.amount.display}`} size={256} />}
          <p className="text-sm text-muted">
            Waiting for payment · expires in {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
          </p>
        </>
      )}
      <Button variant="secondary" onClick={reset}>
        New charge
      </Button>
    </Card>
  );
}

function StaticTab({ merchant }: { merchant: Merchant }) {
  const url = `${window.location.origin}/bills?merchant=${encodeURIComponent(merchant.id)}`;
  const [nfc, setNfc] = useState<{ ok: boolean; text: string } | null>(null);
  const write = async () => {
    try {
      await newNdefReader().write({ records: [{ recordType: 'url', data: url }] });
      setNfc({ ok: true, text: 'Written. Tap the sticker with a phone to test it.' });
    } catch (err) {
      setNfc({ ok: false, text: err instanceof Error ? err.message : 'Couldn’t write to the sticker.' });
    }
  };
  return (
    <div className="flex max-w-lg flex-col gap-4">
      <Card className="print-area flex flex-col items-center gap-3 text-center">
        <QrCode value={url} alt={`QR code to pay ${merchant.name}`} size={256} />
        <p className="text-lg font-extrabold text-navy">{merchant.name}</p>
        <p className="text-sm text-muted">Scan to pay with DAMP</p>
      </Card>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" icon={<Printer className="size-4" aria-hidden />} onClick={() => window.print()}>
          Print
        </Button>
        {nfcSupported() && (
          <Button variant="secondary" icon={<Nfc className="size-4" aria-hidden />} onClick={write}>
            Write to NFC sticker
          </Button>
        )}
      </div>
      {nfc && <Callout tone={nfc.ok ? 'success' : 'danger'}>{nfc.text}</Callout>}
    </div>
  );
}

function RecentTab({ merchant }: { merchant: Merchant }) {
  const charges = useAsync(() => merchantsApi.listCharges(merchant.id), [merchant.id]);
  return (
    <Card>
      <DataTable
        caption="Recent charges"
        rows={charges.data}
        loading={charges.loading}
        error={charges.error ? apiErrorMessage(charges.error) : undefined}
        onRetry={charges.reload}
        rowKey={(c) => c.id}
        empty={{ title: 'No charges yet', body: 'Charges you create appear here.' }}
        columns={[
          { key: 'n', header: 'Number', render: (c) => <span className="font-mono text-[13px] text-muted">{c.number}</span> },
          { key: 'for', header: 'For', hideOnMobile: true, render: (c) => <span className="text-muted">{c.description || '—'}</span> },
          { key: 'when', header: 'Created', hideOnMobile: true, render: (c) => <span className="text-muted">{formatDateTime(c.createdAt)}</span> },
          { key: 'status', header: 'Status', render: (c) => <StatusBadge status={c.status} /> },
          { key: 'fee', header: 'Fee', hideOnMobile: true, render: (c) => (c.receipt ? <ReceiptFee receipt={c.receipt} /> : <span className="text-muted">—</span>) },
          { key: 'amount', header: 'Amount', align: 'right', render: (c) => <MoneyText money={c.amount} /> },
        ]}
      />
    </Card>
  );
}
