import { bpsPercent, type Receipt } from '@damp/web-shared/api/merchants';

/** What a receipt cost the merchant and what they keep, in the currency received. */
export default function ReceiptFee({ receipt }: { receipt: Receipt }) {
  const fee = receipt.fee
    ? `Fee: ${receipt.fee.display}${receipt.feeBps === null ? '' : ` (${bpsPercent(receipt.feeBps)})`}`
    : receipt.feeFailed
      ? 'Fee: not collected'
      : 'Fee: pending';
  return (
    <span className="flex flex-col text-[13px] text-muted">
      <span>{fee}</span>
      <span className="font-semibold text-ink">You keep: {receipt.net.display}</span>
    </span>
  );
}
