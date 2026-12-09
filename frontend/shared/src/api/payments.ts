import { del, get, post, qs, withIdempotency } from './client';
import type { Money } from './money';

/** services/payments, via bff. Shapes mirror its controllers' render functions. */
export type IntentDirection = 'DEPOSIT' | 'WITHDRAWAL' | 'TRANSFER';

export interface PaymentIntent {
  id: string;
  direction: IntentDirection;
  amount: Money;
  status: string;
  rail: string;
  walletId: string;
  bankAccountId: string | null;
  beneficiaryId: string | null;
  invoiceId: string | null;
  merchantId?: string | null;
  billReference?: string | null;
  description: string;
  failureReason: string;
  ledgerTxId: string | null;
  /** e.g. "Check your phone to approve the M-Pesa prompt". */
  customerAction: string | null;
  createdAt: string;
  settledAt: string | null;
  /** Seconds from request to settlement; null while unsettled. Optional so older fixtures still type. */
  settledInSeconds?: number | null;
  /** The withdrawal promise: set once a withdrawal has run late. `paid` is true once the credit landed. */
  promise?: { paid: boolean; creditAmount: Money | null; feeRefund: Money | null } | null;
  /** Cross-asset payments (slice 4a): which wallet funds this intent, and
   * the quote pinning the conversion when it is not the payee currency. */
  sourceWalletId?: string;
  sourceCurrency?: string;
  quoteId?: string;
  sourceAmount?: string;
}

/** What M-Pesa will charge on a top-up or withdrawal (GET /mpesa/charges); `fee` is a KES decimal, '0.00' when nothing is charged. */
export interface MpesaCharge {
  fee: string;
  currency: string;
  note: string;
}

export type InvoiceKind = 'INVOICE' | 'REQUEST' | 'CHARGE';

export interface Invoice {
  id: string;
  number: string;
  amount: Money;
  /** `DECLINED` and `EXPIRED` apply to requests; EXPIRED is reported, not stored. */
  status: string;
  /** A payment request is an invoice with kind REQUEST. Optional so older fixtures still type. */
  kind?: InvoiceKind;
  expiresAt?: string | null;
  dueDate: string | null;
  description: string;
  lineItems: unknown[];
  payerName: string;
  payerEmail: string;
  /** Extra currencies the issuer takes, each priced by a price-lock (POST /invoices/:id/price-lock). */
  acceptedCurrencies?: string[];
  /** Only returned to the issuer. */
  payLink: string | null;
  paidAt: string | null;
  createdAt: string;
}

/** What an unauthenticated payment link resolves to — no ids, no party data. */
export interface PublicInvoice {
  /** What a signed-in payer pays by; lets a link-only request be paid without being addressed to the payer. */
  id?: string;
  kind?: InvoiceKind;
  expiresAt?: string | null;
  number: string;
  amount: Money;
  description: string;
  dueDate: string | null;
  lineItems: unknown[];
  payerName: string;
  /** Set on a POS charge: who is being paid. */
  merchantName?: string | null;
  acceptedCurrencies?: string[];
}

/** A reference-rate price for paying an invoice in an alternative currency; single use, short lived. */
export interface PriceLock {
  id: string;
  invoiceId: string;
  /** What the payer pays, in the lock's currency. */
  amount: Money;
  rate: string;
  expiresAt: string;
}

export interface Bank {
  id: string;
  name: string;
  country: string;
  currency: string;
  swiftCode: string;
  rail: string;
  logoUrl: string | null;
}

export interface BankAccount {
  id: string;
  bankId: string;
  bankName: string;
  accountName: string;
  accountNumberMasked: string;
  currency: string;
  status: string;
  isDefault: boolean;
  verifiedAt: string | null;
}

export interface Beneficiary {
  id: string;
  name: string;
  kind: 'BANK' | 'WALLET' | 'MOBILE' | string;
  bankId: string | null;
  accountRef: string;
  currency: string;
  targetPartyId: string;
}

export type ScheduleFrequency = 'ONCE' | 'WEEKLY' | 'MONTHLY' | 'EVERY_N_DAYS';

export interface ScheduledPayment {
  id: string;
  /** A schedule pays a beneficiary or a merchant (+ billReference), never both. */
  beneficiaryId: string | null;
  merchantId?: string | null;
  billReference?: string | null;
  amount: Money;
  sourceWalletId: string | null;
  description: string;
  frequency: ScheduleFrequency;
  intervalDays: number | null;
  nextRunAt: string;
  endAt: string | null;
  remainingRuns: number | null;
  runsDone: number;
  /** ACTIVE | PAUSED | CANCELLED | COMPLETED */
  status: string;
  createdAt: string;
}

export interface ScheduledRun {
  occurrence: number;
  intentId: string | null;
  status: 'SUCCEEDED' | 'FAILED';
  error: string;
  createdAt: string;
}

export interface NewScheduledPayment {
  beneficiaryId?: string;
  merchantId?: string;
  billReference?: string;
  amount: string;
  currency: string;
  sourceWalletId?: string;
  description?: string;
  frequency: ScheduleFrequency;
  intervalDays?: number;
  startAt: string;
  endAt?: string;
  maxRuns?: number;
}

export const paymentsApi = {
  mpesaCharge: (direction: 'deposit' | 'withdrawal', amount: string) => get<MpesaCharge>(`/mpesa/charges${qs({ direction, amount })}`),
  intents: async () => (await get<{ paymentIntents: PaymentIntent[] }>('/payment-intents')).paymentIntents,
  intent: (id: string) => get<PaymentIntent>(`/payment-intents/${encodeURIComponent(id)}`),
  /** sourceWalletId/sourceAmount/quoteId name the cross-asset legs (slice
   * 4a): the wallet that funds the intent and the quote pinning the
   * conversion — passed through to services/payments untouched. */
  createIntent: (
    input: {
      direction: IntentDirection;
      amount: string;
      currency: string;
      bankAccountId?: string;
      beneficiaryId?: string;
      description?: string;
      phoneNumber?: string;
      sourceWalletId?: string;
      sourceAmount?: string;
      quoteId?: string;
      /** Opt-in conversion: the payee is credited in this currency. Omit to pay directly in the source wallet's. */
      convertTo?: string;
    },
    key: string,
  ) => post<PaymentIntent>('/payment-intents', input, withIdempotency(key)),
  cancelIntent: (id: string) => post<PaymentIntent>(`/payment-intents/${encodeURIComponent(id)}/cancel`),

  scheduledPayments: async () => (await get<{ scheduledPayments: ScheduledPayment[] }>('/scheduled-payments')).scheduledPayments,
  scheduledPayment: (id: string) => get<ScheduledPayment & { runs: ScheduledRun[] }>(`/scheduled-payments/${encodeURIComponent(id)}`),
  createScheduledPayment: (input: NewScheduledPayment) => post<ScheduledPayment>('/scheduled-payments', input),
  pauseScheduledPayment: (id: string) => post<ScheduledPayment>(`/scheduled-payments/${encodeURIComponent(id)}/pause`),
  resumeScheduledPayment: (id: string) => post<ScheduledPayment>(`/scheduled-payments/${encodeURIComponent(id)}/resume`),
  cancelScheduledPayment: (id: string) => post<ScheduledPayment>(`/scheduled-payments/${encodeURIComponent(id)}/cancel`),

  /** `issued` = invoices I sent; `payer` = invoices I owe. */
  invoices: async (role: 'issued' | 'payer' = 'issued', kind?: InvoiceKind) =>
    (await get<{ invoices: Invoice[] }>(`/invoices${qs({ role: role === 'payer' ? 'payer' : undefined, kind })}`)).invoices,
  invoice: (id: string) => get<Invoice>(`/invoices/${encodeURIComponent(id)}`),
  createInvoice: (input: {
    amount: string;
    currency: string;
    payerEmail?: string;
    payerName?: string;
    dueDate?: string;
    description?: string;
    kind?: InvoiceKind;
    expiresInDays?: number;
    acceptedCurrencies?: string[];
  }) => post<Invoice>('/invoices', input),
  /** Prices an open invoice in one of its accepted currencies, valid for about two minutes. */
  priceLock: (id: string, currency: string) => post<PriceLock>(`/invoices/${encodeURIComponent(id)}/price-lock`, { currency }),
  voidInvoice: (id: string) => post<{ id: string; status: 'VOID' }>(`/invoices/${encodeURIComponent(id)}/void`),
  /** The payer refusing a request addressed to them. */
  declineInvoice: (id: string) => post<{ id: string; status: 'DECLINED' }>(`/invoices/${encodeURIComponent(id)}/decline`),
  /** Paying from another wallet carries the same cross-asset legs as
   * createIntent; the body is passed through to the upstream untouched. */
  payInvoice: (
    id: string,
    key: string,
    input: { sourceWalletId?: string; sourceAmount?: string; quoteId?: string; priceLockId?: string } = {},
  ) => post<PaymentIntent>(`/invoices/${encodeURIComponent(id)}/pay`, input, withIdempotency(key)),

  availableBanks: () => get<Bank[]>('/banks/available'),
  bankAccounts: () => get<BankAccount[]>('/banks/user-accounts'),
  registerBankAccount: (input: { bankId: string; accountName: string; accountNumber: string; currency?: string }) =>
    post<BankAccount>('/banks/register', input),
  verifyBankAccount: (accountId: string) => post<BankAccount>('/banks/link', { accountId }),
  removeBankAccount: (accountId: string) => del<unknown>(`/banks/user-accounts/${encodeURIComponent(accountId)}`),
  beneficiaries: () => get<Beneficiary[]>('/banks/beneficiaries'),
  addBeneficiary: (input: { name: string; kind?: 'BANK' | 'WALLET' | 'MOBILE'; bankId?: string; accountRef: string; currency: string }) =>
    post<Beneficiary>('/banks/beneficiaries', input),
};

/** services/payments' public origin (no gateway, no token): payment links and the withdrawal stats. */
export function paymentsPublicBase(): string {
  const base =
    (typeof window !== 'undefined' && (window.RUNTIME_CONFIG as Record<string, string | undefined> | undefined)?.VITE_PAYMENTS_PUBLIC_URL) ||
    'http://localhost:13003';
  return base.replace(/\/$/, '');
}

/**
 * Resolves a payment link. This route is deliberately NOT behind the
 * gateway (auth-proxy has no rule for it — the token is the credential), so
 * it goes straight to services/payments' public origin.
 */
export async function resolvePaymentLink(token: string): Promise<PublicInvoice> {
  const response = await fetch(`${paymentsPublicBase()}/invoices/pay/${encodeURIComponent(token)}`);
  if (response.status === 404) throw new Error('This payment link is not valid, or the invoice has already been paid or voided.');
  if (!response.ok) throw new Error('We couldn’t open this payment link. Try again in a moment.');
  return response.json();
}
