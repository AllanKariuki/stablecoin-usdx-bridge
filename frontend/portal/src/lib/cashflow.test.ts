import { describe, expect, it } from 'vitest';
import type { Transaction } from '@damp/web-shared/api';
import { cashFlow } from './cashflow';
import type { RateMap } from './portfolio';

const NOW = new Date('2026-12-14T12:00:00Z');
const own = new Set(['acct-w-usd', 'acct-w-kes']);
const rates: RateMap = new Map([['KES', { currency: 'KES', rate: '100', status: 'OK', sources: [], at: '', change_24h_pct: null }]]);

const entry = (wallet: string, direction: 'DEBIT' | 'CREDIT', amount: string, currency = 'USD') => ({
  lineNo: 1, accountId: `acct-${wallet}`, direction, currency, description: '',
  amount: { amount, currency, decimals: 2, display: amount },
  runningBalance: { amount: '0', currency, decimals: 2, display: '0' },
});
const tx = (id: string, valueDate: string, entries: Transaction['entries'], patch: Partial<Transaction> = {}): Transaction => ({
  id, type: 'TRANSFER', status: 'POSTED', reversed: false, valueDate, description: '', externalRef: '', createdAt: valueDate, entries, ...patch,
});

describe('cashFlow', () => {
  it('classifies in vs out and buckets by day', () => {
    const r = cashFlow([
      tx('a', '2026-12-14', [entry('w-usd', 'CREDIT', '10.10'), entry('ext', 'DEBIT', '10.10')]),
      tx('b', '2026-12-14', [entry('w-usd', 'DEBIT', '0.20'), entry('ext', 'CREDIT', '0.20')]),
      tx('c', '2026-12-13', [entry('w-usd', 'CREDIT', '5')]),
    ], own, rates, 'USD', 7, NOW);
    expect(r.buckets).toHaveLength(7);
    expect(r.buckets[6]).toMatchObject({ start: '2026-12-14', in: '10.1', out: '0.2' });
    expect(r.buckets[5]).toMatchObject({ start: '2026-12-13', in: '5' });
    expect(r.totalIn).toBe('15.1');
    expect(r.net).toBe('14.9');
    expect(r.count).toBe(3);
  });

  it('buckets weekly for 90d and ignores older or future transactions', () => {
    const r = cashFlow([
      tx('a', '2026-12-14', [entry('w-usd', 'CREDIT', '1')]),
      tx('b', '2026-12-08', [entry('w-usd', 'CREDIT', '2')]),
      tx('c', '2026-12-07', [entry('w-usd', 'CREDIT', '4')]),
      tx('old', '2026-09-01', [entry('w-usd', 'CREDIT', '100')]),
      tx('future', '2026-12-20', [entry('w-usd', 'CREDIT', '100')]),
    ], own, rates, 'USD', 90, NOW);
    expect(r.buckets).toHaveLength(13);
    expect(r.buckets[12]).toMatchObject({ start: '2026-12-08', in: '3' }); // Dec 8–14
    expect(r.buckets[11].in).toBe('4'); // Dec 1–7
    expect(r.totalIn).toBe('7');
  });

  it('skips reversed, failed, hold, release, reversal, conversion, USD-X and bridge transactions', () => {
    const r = cashFlow([
      tx('a', '2026-12-14', [entry('w-usd', 'CREDIT', '9')], { reversed: true }),
      tx('b', '2026-12-14', [entry('w-usd', 'CREDIT', '9')], { status: 'FAILED' }),
      tx('c', '2026-12-14', [entry('w-usd', 'DEBIT', '9')], { type: 'FUNDS_HOLD' }),
      tx('d', '2026-12-14', [entry('w-usd', 'CREDIT', '9')], { type: 'FUNDS_RELEASE' }),
      tx('e', '2026-12-14', [entry('w-usd', 'CREDIT', '9')], { type: 'REVERSAL' }),
      tx('f', '2026-12-14', [entry('w-usd', 'CREDIT', '9')], { type: 'FX_CONVERSION' }),
      tx('g', '2026-12-14', [entry('w-usd', 'CREDIT', '9')], { type: 'USDX_REDEEM' }),
      tx('h', '2026-12-14', [entry('w-usd', 'DEBIT', '9')], { type: 'CHAIN_BRIDGE_OUT' }),
    ], own, rates, 'USD', 30, NOW);
    expect(r.totalIn).toBe('0');
    expect(r.totalOut).toBe('0');
    expect(r.count).toBe(0);
  });

  it('excludes transfers between own wallets and conversions', () => {
    const r = cashFlow([
      tx('own', '2026-12-14', [entry('w-usd', 'DEBIT', '10'), entry('w-kes', 'CREDIT', '10', 'USD')]),
      tx('fx', '2026-12-14', [entry('w-usd', 'DEBIT', '10'), entry('w-kes', 'CREDIT', '1000', 'KES')]),
    ], own, rates, 'USD', 30, NOW);
    expect(r.totalIn).toBe('0');
    expect(r.totalOut).toBe('0');
  });

  it('converts through the rate board and flags unpriced currencies', () => {
    const r = cashFlow([
      tx('a', '2026-12-14', [entry('w-kes', 'CREDIT', '1000', 'KES')]),
      tx('b', '2026-12-14', [entry('w-usd', 'DEBIT', '2', 'USD')]),
      tx('c', '2026-12-14', [entry('w-usd', 'CREDIT', '5', 'EUR')]),
    ], own, rates, 'USD', 30, NOW);
    expect(r.totalIn).toBe('10'); // 1000 KES / 100 per USD
    expect(r.totalOut).toBe('2');
    expect(r.unpriced).toEqual(['EUR']);
    expect(r.count).toBe(2);
  });
});
