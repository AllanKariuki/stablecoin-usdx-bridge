export const CATEGORIES = [
  'GROCERIES', 'UTILITIES', 'AIRTIME', 'INTERNET_TV', 'STREAMING', 'SHOPPING', 'EDUCATION', 'GOVERNMENT',
  'TRANSPORT', 'FOOD', 'HEALTH', 'RENT', 'TRANSFERS', 'BILLS', 'CASH_OUT', 'OTHER',
] as const;
export type Category = (typeof CATEGORIES)[number];

export function isCategory(value: unknown): value is Category {
  return (CATEGORIES as readonly string[]).includes(value as string);
}

/**
 * The category an outflow gets before the party overrides it. Merchant
 * categories are a subset of the planning list, so they map by name.
 */
export function categoryOf(
  intent: { direction: string; merchantId: string | null; invoiceId: string | null; beneficiaryId: string | null },
  merchant: { category: string } | null = null,
): Category {
  if (intent.merchantId && merchant && isCategory(merchant.category)) return merchant.category;
  if (intent.invoiceId) return 'BILLS';
  if (intent.direction === 'TRANSFER' && intent.beneficiaryId) return 'TRANSFERS';
  if (intent.direction === 'WITHDRAWAL') return 'CASH_OUT';
  return 'OTHER';
}
