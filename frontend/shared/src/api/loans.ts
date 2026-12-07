import { get, post, qs, withIdempotency } from './client';

/** Loans in services/payments, via bff. Shapes mirror loans.service.ts; amounts are decimal strings. */
export type LoanStatus = 'APPLIED' | 'APPROVED' | 'DECLINED' | 'DISBURSED' | 'REPAID' | 'DEFAULTED' | 'WRITTEN_OFF' | 'CANCELLED';

/** Loans a customer still owes on or is waiting on; the rest are history. */
export const OPEN_LOAN_STATUSES: LoanStatus[] = ['APPLIED', 'APPROVED', 'DISBURSED', 'DEFAULTED'];

export interface LoanProduct {
  id: string;
  name: string;
  currency: string;
  minAmount: string;
  maxAmount: string;
  termMonthsOptions: number[];
  aprBps: number;
  originationFeeBps: number;
  lateFee: string;
  minScore: number;
}

export interface CreditScore {
  score: number;
  factors: Array<{ name: string; impact: number; detail: string }>;
}

export interface ScheduleRow {
  seq: number;
  dueDate: string;
  principalDue: string;
  interestDue: string;
}

export interface LoanPreview {
  currency: string;
  aprBps: number;
  fee: string;
  schedule: ScheduleRow[];
}

export interface Loan {
  id: string;
  productId: string;
  productName: string;
  walletId: string;
  currency: string;
  principal: string;
  termMonths: number;
  aprBps: number;
  fee: string;
  status: LoanStatus;
  scoreAtApplication: number;
  decisionNote: string;
  /** Approvals given so far, of `approvalsRequired` (2 above the dual-approval threshold). */
  approvals: number;
  approvalsRequired: number;
  outstandingPrincipal: string;
  nextDue: { seq: number; dueDate: string; amount: string } | null;
  createdAt: string;
}

export interface LoanInstallment {
  seq: number;
  dueDate: string;
  principalDue: string;
  interestDue: string;
  feeDue: string;
  paidPrincipal: string;
  paidInterest: string;
  paidFee: string;
  status: 'DUE' | 'PAID' | 'OVERDUE';
  paidAt: string | null;
}

export interface LoanMovement {
  id: string;
  type: string;
  status: string;
  description: string;
  createdAt: string;
}

/** `payoffAmount` is what clears the loan today: due fees, interest and principal, plus only the principal of future installments. */
export type LoanDetail = Loan & { payoffAmount: string; installments: LoanInstallment[]; movements: LoanMovement[] };

export interface LoanBook {
  byStatus: Array<{ status: LoanStatus; currency: string; count: number; outstanding: string }>;
  overdueCount: number;
  overdue: Array<Loan & { overdueInstallments: number; oldestDueDate: string }>;
}

const enc = encodeURIComponent;

export const loansApi = {
  products: async () => (await get<{ products: LoanProduct[] }>('/loans/products')).products,
  creditScore: () => get<CreditScore>('/loans/credit-score'),
  preview: (productId: string, amount: string, termMonths: number) =>
    get<LoanPreview>(`/loans/preview${qs({ productId, amount, termMonths })}`),
  apply: (input: { productId: string; amount: string; termMonths: number; walletId: string }) => post<Loan>('/loans/applications', input),
  list: async () => (await get<{ loans: Loan[] }>('/loans')).loans,
  get: (id: string) => get<LoanDetail>(`/loans/${enc(id)}`),
  cancel: (id: string) => post<Loan>(`/loans/${enc(id)}/cancel`),
  repay: (id: string, amount: string, key: string) => post<Loan>(`/loans/${enc(id)}/repay`, { amount }, withIdempotency(key)),

  review: async (status: LoanStatus = 'APPLIED') => (await get<{ loans: Loan[] }>(`/loans/review${qs({ status })}`)).loans,
  approve: (id: string) => post<Loan>(`/loans/${enc(id)}/approve`),
  decline: (id: string, note: string) => post<Loan>(`/loans/${enc(id)}/decline`, { note }),
  writeOff: (id: string) => post<Loan>(`/loans/${enc(id)}/write-off`),
  book: () => get<LoanBook>('/loans/book'),
};
