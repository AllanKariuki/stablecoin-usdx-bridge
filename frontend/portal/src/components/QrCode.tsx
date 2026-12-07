import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

/** A QR code for `value`, rendered as an SVG image; shared by requests and (later) POS. */
export default function QrCode({ value, alt, size = 192 }: { value: string; alt: string; size?: number }) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    QRCode.toString(value, { type: 'svg', margin: 1 })
      .then((svg) => live && setSrc(`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`))
      .catch(() => live && setSrc(null));
    return () => {
      live = false;
    };
  }, [value]);

  return src ? <img src={src} alt={alt} width={size} height={size} className="rounded-lg bg-white" /> : <div style={{ width: size, height: size }} aria-hidden />;
}
