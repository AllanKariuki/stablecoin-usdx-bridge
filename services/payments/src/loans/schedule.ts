import { decimalsFor, fromScaled, toScaled } from '../money/money';
import type { Installment } from './loans.repository';

export interface ScheduleRow {
  seq: number;
  dueDate: string; // YYYY-MM-DD
  principalDue: string;
  interestDue: string;
}

/** a / b rounded half up, for non-negative integers. */
function divRound(a: bigint, b: bigint): bigint {
  return (2n * a + b) / (2n * b);
}

/** `from` plus `months`, clamped to the target month's last day (31 Jan + 1 month is 28/29 Feb). */
export function addMonths(from: Date, months: number): string {
  const first = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(from.getUTCDate(), last));
  return first.toISOString().slice(0, 10);
}

/** The origination fee: principal * feeBps / 10000, rounded half up at the currency's scale. */
export function originationFee(principal: string, feeBps: number, currency: string): string {
  const d = decimalsFor(currency);
  return fromScaled(divRound(toScaled(principal, d) * BigInt(feeBps), 10_000n), d);
}

/**
 * The standard amortised schedule, in exact integer arithmetic.
 *
 * With monthly rate r = a/b (a = aprBps, b = 120000) the level payment is
 * P = A * r * (1+r)^n / ((1+r)^n - 1). Each month's interest is the opening
 * balance times r, rounded; principal is the payment less interest. The last
 * installment pays whatever principal is left, so principal sums to the loan
 * exactly and rounding lands there.
 */
export function buildSchedule(input: { principal: string; currency: string; aprBps: number; termMonths: number; start: Date }): ScheduleRow[] {
  const d = decimalsFor(input.currency);
  const amount = toScaled(input.principal, d);
  const n = input.termMonths;
  const a = BigInt(input.aprBps);
  const b = 120_000n;

  let payment: bigint;
  if (a === 0n) {
    payment = divRound(amount, BigInt(n));
  } else {
    const grown = (a + b) ** BigInt(n);
    payment = divRound(amount * a * grown, b * (grown - b ** BigInt(n)));
  }

  const rows: ScheduleRow[] = [];
  let balance = amount;
  for (let seq = 1; seq <= n; seq++) {
    const interest = divRound(balance * a, b);
    const principal = seq === n ? balance : payment - interest;
    rows.push({
      seq,
      dueDate: addMonths(input.start, seq),
      principalDue: fromScaled(principal, d),
      interestDue: fromScaled(interest, d),
    });
    balance -= principal;
  }
  return rows;
}

/** The unpaid amounts of an installment, scaled. */
function owed(i: Installment, d: number) {
  return {
    fee: toScaled(i.feeDue, d) - toScaled(i.paidFee, d),
    interest: toScaled(i.interestDue, d) - toScaled(i.paidInterest, d),
    principal: toScaled(i.principalDue, d) - toScaled(i.paidPrincipal, d),
  };
}

/** Everything still owed on a schedule: fees, interest and principal. */
export function totalOutstanding(installments: Installment[], currency: string): bigint {
  const d = decimalsFor(currency);
  return installments.reduce((sum, i) => {
    const o = owed(i, d);
    return sum + o.fee + o.interest + o.principal;
  }, 0n);
}

/**
 * What a borrower can pay today: fees, interest and principal of installments
 * already due, plus only the outstanding principal of future ones (their
 * scheduled interest has not accrued, so early payment never collects it).
 */
export function totalPayable(installments: Installment[], currency: string, today: string): bigint {
  const d = decimalsFor(currency);
  return installments.reduce((sum, i) => {
    if (i.status === 'PAID') return sum;
    const o = owed(i, d);
    return sum + (i.dueDate <= today ? o.fee + o.interest + o.principal : o.principal);
  }, 0n);
}

/**
 * Spends `amount` (scaled) in two passes, oldest first.
 *  1. Installments due on or before `today` (DUE or OVERDUE): late fee, then
 *     interest, then principal.
 *  2. Whatever is left pays the principal only of future installments. One
 *     paid off in full has its unpaid scheduled interest waived (interestDue
 *     becomes paidInterest) and is PAID; one partly prepaid keeps interest
 *     reduced pro rata to its remaining principal:
 *     interest = round(interest * remainingAfter / remainingBefore), half up.
 * Returns the installments it touched and what went to each bucket. The caller
 * has already refused an amount above totalPayable.
 */
export function allocate(installments: Installment[], amount: bigint, currency: string, now: Date, today: string): { changed: Installment[]; fee: bigint; interest: bigint; principal: bigint } {
  const d = decimalsFor(currency);
  const out = { changed: [] as Installment[], fee: 0n, interest: 0n, principal: 0n };
  let left = amount;
  const open = [...installments].sort((a, b) => a.seq - b.seq).filter((i) => i.status !== 'PAID');
  for (const i of open.filter((x) => x.dueDate <= today)) {
    if (left === 0n) break;
    const o = owed(i, d);
    const fee = left < o.fee ? left : o.fee;
    left -= fee;
    const interest = left < o.interest ? left : o.interest;
    left -= interest;
    const principal = left < o.principal ? left : o.principal;
    left -= principal;
    const settled = fee === o.fee && interest === o.interest && principal === o.principal;
    out.changed.push({
      ...i,
      paidFee: fromScaled(toScaled(i.paidFee, d) + fee, d),
      paidInterest: fromScaled(toScaled(i.paidInterest, d) + interest, d),
      paidPrincipal: fromScaled(toScaled(i.paidPrincipal, d) + principal, d),
      status: settled ? 'PAID' : i.status,
      paidAt: settled ? now : i.paidAt,
    });
    out.fee += fee;
    out.interest += interest;
    out.principal += principal;
  }
  for (const i of open.filter((x) => x.dueDate > today)) {
    if (left === 0n) break;
    const before = owed(i, d).principal;
    const principal = left < before ? left : before;
    left -= principal;
    const after = before - principal;
    const paidPrincipal = fromScaled(toScaled(i.paidPrincipal, d) + principal, d);
    out.principal += principal;
    out.changed.push(
      after === 0n
        ? { ...i, paidPrincipal, interestDue: i.paidInterest, status: 'PAID', paidAt: now }
        : { ...i, paidPrincipal, interestDue: fromScaled(divRound(toScaled(i.interestDue, d) * after, before), d) },
    );
  }
  return out;
}
