/**
 * The only codes the scanner acts on: this app's own pay link for a charge or
 * request, or a merchant's static QR. Returns the in-app route to open, or null.
 * Anything else (a foreign origin, javascript:, another path) is rejected so a
 * sticker can never steer the app somewhere unexpected.
 */
export function parsePayCode(raw: string, origin = window.location.origin): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.origin !== origin) return null;
  if (/^\/pay\/[\w-]+$/.test(url.pathname)) return url.pathname;
  const merchant = url.searchParams.get('merchant');
  if (url.pathname === '/bills' && merchant && /^[\w-]+$/.test(merchant)) return `/bills?merchant=${encodeURIComponent(merchant)}`;
  return null;
}

/** The slice of Web NFC (Chromium on Android only; not in lib.dom) this app uses. */
export interface NdefReader {
  write(message: { records: Array<{ recordType: string; data: string }> }): Promise<void>;
  scan(options?: { signal?: AbortSignal }): Promise<void>;
  onreading: ((event: { message: { records: Array<{ recordType: string; data?: DataView }> } }) => void) | null;
}

export const nfcSupported = () => 'NDEFReader' in window;
export const newNdefReader = () => new (window as unknown as { NDEFReader: new () => NdefReader }).NDEFReader();
