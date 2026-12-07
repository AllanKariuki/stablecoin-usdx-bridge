import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Nfc, ScanLine } from 'lucide-react';
import { Button, Callout, Card, Field, Input, PageHeader } from '@damp/web-shared/ui';
import { newNdefReader, nfcSupported, parsePayCode } from '../lib/payCode';

const REJECTED = 'Not a DAMP payment code.';

/** Scan a till's QR with the camera, tap its NFC sticker, or paste its link; then pay on the page it names. */
export default function ScanPage() {
  const navigate = useNavigate();
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pasted, setPasted] = useState('');
  const [tapping, setTapping] = useState(false);
  const hasCamera = 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia;

  const open = (raw: string) => {
    const route = parsePayCode(raw);
    if (route) navigate(route);
    else setError(REJECTED);
  };

  useEffect(() => {
    if (!hasCamera) return;
    let stream: MediaStream | undefined;
    let timer: number | undefined;
    let live = true;
    const detector = new (window as unknown as { BarcodeDetector: new (o: { formats: string[] }) => { detect(v: HTMLVideoElement): Promise<Array<{ rawValue: string }>> } }).BarcodeDetector({ formats: ['qr_code'] });
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' } })
      .then((s) => {
        if (!live) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        const el = video.current!;
        el.srcObject = s;
        void el.play();
        timer = window.setInterval(async () => {
          const code = (await detector.detect(el).catch(() => []))[0];
          if (code) open(code.rawValue);
        }, 400);
      })
      .catch(() => live && setError('Camera unavailable. Paste the payment link below instead.'));
    return () => {
      live = false;
      window.clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasCamera]);

  // Aborted on unmount, which also ends an in-flight scan.
  const tap = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => tap.current?.abort(), []);
  const startTap = async () => {
    tap.current?.abort();
    tap.current = new AbortController();
    setError(null);
    try {
      const reader = newNdefReader();
      reader.onreading = ({ message }) => {
        const record = message.records.find((r) => r.recordType === 'url' && r.data);
        tap.current?.abort();
        setTapping(false);
        open(record ? new TextDecoder().decode(record.data) : '');
      };
      await reader.scan({ signal: tap.current.signal });
      setTapping(true);
    } catch {
      setError('Couldn’t start NFC. Allow NFC access, or scan the QR code instead.');
    }
  };

  return (
    <>
      <PageHeader eyebrow="Scan to pay" title="Scan to pay" description="Scan a merchant’s QR code or tap their NFC sticker to pay from any of your wallets." />
      <Card className="flex max-w-lg flex-col gap-4">
        {hasCamera ? (
          <video ref={video} className="aspect-square w-full rounded-xl bg-black object-cover" muted playsInline aria-label="Camera view" />
        ) : (
          <p className="flex items-center gap-2 text-sm text-muted">
            <ScanLine className="size-4" aria-hidden /> This browser can’t scan QR codes. Paste the payment link instead.
          </p>
        )}
        {error && <Callout tone="danger">{error}</Callout>}
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            open(pasted);
          }}
        >
          <Field label="Payment link">
            <Input value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="https://…/pay/…" />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={!pasted.trim()}>
              Continue
            </Button>
            {nfcSupported() && (
              <Button type="button" variant="secondary" icon={<Nfc className="size-4" aria-hidden />} onClick={startTap} loading={tapping}>
                Tap to pay
              </Button>
            )}
          </div>
        </form>
      </Card>
    </>
  );
}
