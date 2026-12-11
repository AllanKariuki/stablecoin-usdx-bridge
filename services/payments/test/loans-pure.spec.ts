import { addMonths, allocate, buildSchedule, originationFee, totalPayable } from '../src/loans/schedule';
import { scoreOf } from '../src/loans/scoring';
import { Installment } from '../src/loans/loans.repository';
import { fromScaled, toScaled } from '../src/money/money';

describe('credit score', () => {
  const base = { kycRank: 1, kycTier: 'TIER_1', accountAgeDays: 0, inflowCount90: 0, onTime: 0, late: 0, defaults: 0 };

  it('explains each factor and sums them onto the base', () => {
    const s = scoreOf({ ...base, accountAgeDays: 95, inflowCount90: 3, onTime: 2, late: 1 });
    expect(s.factors.map((f) => [f.name, f.impact])).toEqual([
      ['Identity verification', 40],
      ['Account age', 15],
      ['Recent inflows', 24],
      ['Repayment history', 10],
    ]);
    expect(s.score).toBe(520 + 40 + 15 + 24 + 10);
    expect(s.factors[1].detail).toBe('3 months on the platform');
  });

  it('clamps to 300-850 and punishes defaults hard', () => {
    expect(scoreOf({ ...base, kycRank: 0, defaults: 3 }).score).toBe(300);
    expect(scoreOf({ ...base, kycRank: 5, accountAgeDays: 900, inflowCount90: 50, onTime: 20 }).score).toBe(850);
  });
});

describe('amortised schedule', () => {
  it('sums principal exactly and lets the last installment absorb rounding', () => {
    const rows = buildSchedule({ principal: '10000.00', currency: 'KES', aprBps: 1800, termMonths: 3, start: new Date('2026-01-15T00:00:00Z') });
    expect(rows.map((r) => r.dueDate)).toEqual(['2026-02-15', '2026-03-15', '2026-04-15']);
    const sum = rows.reduce((s, r) => s + toScaled(r.principalDue, 2), 0n);
    expect(fromScaled(sum, 2)).toBe('10000.00');
    // 18% APR: the first month's interest is 10000 * 1.5% exactly.
    expect(rows[0].interestDue).toBe('150.00');
    // Level payment is 3,383.25 (rounded), so the last installment's principal is the remainder, not the level figure.
    const level = toScaled(rows[0].principalDue, 2) + toScaled(rows[0].interestDue, 2);
    expect(level).toBe(toScaled(rows[1].principalDue, 2) + toScaled(rows[1].interestDue, 2));
    expect(rows[2].principalDue).toBe(fromScaled(10000_00n - toScaled(rows[0].principalDue, 2) - toScaled(rows[1].principalDue, 2), 2));
  });

  it('handles an awkward principal over twelve months and a zero rate', () => {
    const rows = buildSchedule({ principal: '1234.57', currency: 'USD', aprBps: 1200, termMonths: 12, start: new Date('2026-01-31T00:00:00Z') });
    expect(fromScaled(rows.reduce((s, r) => s + toScaled(r.principalDue, 2), 0n), 2)).toBe('1234.57');
    expect(rows[0].dueDate).toBe('2026-02-28');
    const flat = buildSchedule({ principal: '100.00', currency: 'USD', aprBps: 0, termMonths: 3, start: new Date('2026-01-01T00:00:00Z') });
    expect(flat.map((r) => r.principalDue)).toEqual(['33.33', '33.33', '33.34']);
    expect(flat[0].interestDue).toBe('0.00');
  });

  it('computes the origination fee and clamps month ends', () => {
    expect(originationFee('10000.00', 200, 'KES')).toBe('200.00');
    expect(addMonths(new Date('2026-12-31T00:00:00Z'), 2)).toBe('2027-02-28');
  });
});

describe('repayment allocation', () => {
  const inst = (seq: number, over: Partial<Installment> = {}): Installment => ({
    id: `i${seq}`, loanId: 'l', seq, dueDate: '2026-01-01', principalDue: '100.00', interestDue: '10.00', feeDue: '0', paidPrincipal: '0',
    paidInterest: '0', paidFee: '0', status: 'DUE', paidAt: null, ...over,
  });

  it('pays fee, then interest, then principal, oldest installment first', () => {
    const r = allocate([inst(2), inst(1, { feeDue: '5.00', status: 'OVERDUE' })], 140_00n, 'KES', new Date(), '2026-01-01');
    expect(r.fee).toBe(5_00n);
    expect(r.interest).toBe(20_00n);
    expect(r.principal).toBe(115_00n);
    expect(r.changed.map((i) => [i.seq, i.status])).toEqual([[1, 'PAID'], [2, 'DUE']]);
    expect(r.changed[1]).toMatchObject({ paidInterest: '10.00', paidPrincipal: '15.00' });
  });

  it('collects only principal on future installments and waives interest once one is paid off', () => {
    const future = (seq: number) => inst(seq, { dueDate: '2026-02-01' });
    const all = [inst(1), future(2), future(3)];
    expect(totalPayable(all, 'KES', '2026-01-01')).toBe(110_00n + 100_00n + 100_00n);
    const r = allocate(all, 310_00n, 'KES', new Date(), '2026-01-01');
    expect(r.interest).toBe(10_00n);
    expect(r.principal).toBe(300_00n);
    expect(r.changed.map((i) => [i.seq, i.status, i.interestDue])).toEqual([[1, 'PAID', '10.00'], [2, 'PAID', '0'], [3, 'PAID', '0']]);
  });

  it('reduces a partly prepaid future installment\'s interest pro rata', () => {
    const r = allocate([inst(1, { dueDate: '2026-02-01' })], 25_00n, 'KES', new Date(), '2026-01-01');
    expect(r.interest).toBe(0n);
    expect(r.changed[0]).toMatchObject({ paidPrincipal: '25.00', interestDue: '7.50', status: 'DUE' });
  });
});
