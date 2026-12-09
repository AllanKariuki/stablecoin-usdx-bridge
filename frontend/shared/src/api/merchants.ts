import { del, get, post, qs, withIdempotency } from './client';
import type { Money } from './money';
import type { Invoice, PaymentIntent } from './payments';

/** The merchant directory in services/payments, via bff. Shapes mirror merchants.controller.ts. */
export type MerchantCategory = 'UTILITIES' | 'AIRTIME' | 'INTERNET_TV' | 'STREAMING' | 'SHOPPING' | 'EDUCATION' | 'GOVERNMENT' | 'OTHER';
export type MerchantStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';

export const MERCHANT_CATEGORIES: Array<{ value: MerchantCategory; label: string }> = [
  { value: 'UTILITIES', label: 'Utilities' },
  { value: 'AIRTIME', label: 'Airtime' },
  { value: 'INTERNET_TV', label: 'Internet & TV' },
  { value: 'STREAMING', label: 'Streaming' },
  { value: 'SHOPPING', label: 'Shopping' },
  { value: 'EDUCATION', label: 'Education' },
  { value: 'GOVERNMENT', label: 'Government' },
  { value: 'OTHER', label: 'Other' },
];

export type FeeTier = 'STARTER' | 'BUSINESS' | 'FOUNDING';
export const FEE_TIERS: Array<{ value: FeeTier; label: string }> = [
  { value: 'STARTER', label: 'Starter' },
  { value: 'BUSINESS', label: 'Business' },
  { value: 'FOUNDING', label: 'Founding' },
];

/** 50 bps is "0.5%". */
export const bpsPercent = (bps: number) => `${bps / 100}%`;

/**
 * What one receipt cost the merchant. fee is null while it is undecided or
 * when the ledger refused it (feeFailed); net is then the whole gross.
 */
export interface Receipt {
  gross: Money;
  fee: Money | null;
  feeBps: number | null;
  feeFailed: boolean;
  net: Money;
}

export interface MerchantReceipt extends Receipt {
  id: string;
  merchantId: string;
  merchantName: string;
  description: string;
  billReference: string | null;
  settledAt: string | null;
}

export interface Merchant {
  id: string;
  name: string;
  category: MerchantCategory;
  description: string;
  /** Settlement currency: what the merchant is paid in. */
  currency: string;
  /** What it takes. A RAIL biller lists just its one currency; settlementWalletId is only given to the owning company. */
  acceptedCurrencies?: Array<{ currency: string; settlementWalletId: string | null }>;
  /** WALLET = a DAMP company (internal transfer); RAIL = an external biller. */
  settlementKind: 'WALLET' | 'RAIL';
  /** e.g. "Meter number", and the regex its values must satisfy. */
  referenceLabel: string;
  referencePattern: string;
  status: MerchantStatus;
  reviewNote: string;
  /** Given to the owning company and to staff only. */
  feeTier?: FeeTier;
  /** A FOUNDING merchant pays no fee until this date. */
  foundingUntil?: string | null;
  createdAt: string;
}

export interface SavedMerchant {
  id: string;
  merchantId: string;
  billReference: string;
  nickname: string;
  createdAt: string;
}

export type MerchantPayment = PaymentIntent & { merchantName: string };

export interface MerchantApplication {
  name: string;
  category: MerchantCategory;
  description?: string;
  settlementWalletId: string;
  referenceLabel?: string;
  referencePattern?: string;
}

/** A POS charge: an invoice of kind CHARGE; `payLink` is what the till's QR encodes. */
export type Charge = Pick<Invoice, 'id' | 'number' | 'amount' | 'status' | 'expiresAt' | 'description' | 'payLink' | 'paidAt' | 'createdAt'> & {
  /** Present on the till's list once the charge is paid. */
  receipt?: Receipt | null;
};

/** Whether `reference` satisfies the merchant's pattern (the server checks again). */
export const referenceValid = (m: Pick<Merchant, 'referencePattern'>, reference: string) => {
  try {
    return new RegExp(m.referencePattern).test(reference);
  } catch {
    return true;
  }
};

export const merchantsApi = {
  list: async (category?: MerchantCategory, q?: string) =>
    (await get<{ merchants: Merchant[] }>(`/merchants${qs({ category, q: q || undefined })}`)).merchants,
  saved: async () => (await get<{ saved: SavedMerchant[] }>('/merchants/saved')).saved,
  save: (input: { merchantId: string; billReference: string; nickname?: string }) => post<SavedMerchant>('/merchants/saved', input),
  unsave: (id: string) => del<unknown>(`/merchants/saved/${encodeURIComponent(id)}`),
  payments: async () => (await get<{ payments: MerchantPayment[] }>('/merchants/payments')).payments,
  /** sourceWalletId/sourceAmount/quoteId are the same cross-asset legs as a payment intent. */
  pay: (
    merchantId: string,
    input: { billReference: string; amount: string; currency?: string; sourceWalletId?: string; sourceAmount?: string; quoteId?: string; convertTo?: string },
    key: string,
  ) => post<PaymentIntent>(`/merchants/${encodeURIComponent(merchantId)}/pay`, input, withIdempotency(key)),

  apply: (input: MerchantApplication) => post<Merchant>('/merchants/apply', input),
  /** What the caller's companies received, each with its fee, and the all-time totals per currency. */
  received: () => get<{ payments: MerchantReceipt[]; totals: Array<Pick<Receipt, 'gross' | 'fee' | 'net'>> }>('/merchants/payments-received'),
  mine: async () => (await get<{ merchants: Merchant[] }>('/merchants/mine')).merchants,
  /** Take another currency, settling into the given wallet (its currency is the one accepted). */
  acceptCurrency: (merchantId: string, settlementWalletId: string) =>
    post<Merchant>(`/merchants/${encodeURIComponent(merchantId)}/currencies`, { settlementWalletId }),

  createCharge: (merchantId: string, input: { amount: string; description?: string; expiresInMinutes?: number }) =>
    post<Charge>(`/merchants/${encodeURIComponent(merchantId)}/charges`, input),
  listCharges: async (merchantId: string) => (await get<{ charges: Charge[] }>(`/merchants/${encodeURIComponent(merchantId)}/charges`)).charges,
  getCharge: (merchantId: string, invoiceId: string) =>
    get<Charge>(`/merchants/${encodeURIComponent(merchantId)}/charges/${encodeURIComponent(invoiceId)}`),

  /** foundingPlaces: how many of the limited founding-tier places staff have given out. */
  review: (status: MerchantStatus = 'PENDING') =>
    get<{ merchants: Merchant[]; foundingPlaces: { used: number; max: number } }>(`/merchants/review${qs({ status })}`),
  approve: (id: string) => post<Merchant>(`/merchants/${encodeURIComponent(id)}/approve`),
  reject: (id: string, note: string) => post<Merchant>(`/merchants/${encodeURIComponent(id)}/reject`, { note }),
  setTier: (id: string, tier: FeeTier) => post<Merchant & { foundingPlaces: { used: number; max: number } }>(`/merchants/${encodeURIComponent(id)}/tier`, { tier }),
  suspend: (id: string, note: string) => post<Merchant>(`/merchants/${encodeURIComponent(id)}/suspend`, { note }),
};
