import { merchantFee, MerchantFeeConfig, receiptOf } from '../src/merchants/merchant-fee';

const config: MerchantFeeConfig = { starterBps: 50, businessBps: 40, freeUnderKes: '500', capKes: '200', foundingMax: 50 };
const now = new Date('2026-12-09T00:00:00Z');
const base = { currency: 'KES', tier: 'STARTER' as const, foundingUntil: null, now, kesRate: null, config };

describe('merchantFee', () => {
  it('is free at exactly KES 500 and charges from the first cent above it', () => {
    expect(merchantFee({ ...base, amount: '500.00' })).toEqual({ fee: '0.00', bps: 50, reason: 'FREE_BAND' });
    expect(merchantFee({ ...base, amount: '500.01' })).toMatchObject({ fee: '2.50', reason: 'STANDARD' });
  });

  it('rounds down, never up: 0.5% of 501 is 2.505, charged 2.50', () => {
    expect(merchantFee({ ...base, amount: '501.00' })).toEqual({ fee: '2.50', bps: 50, reason: 'STANDARD' });
  });

  it('caps at KES 200', () => {
    expect(merchantFee({ ...base, amount: '40000.00' })).toMatchObject({ fee: '200.00', reason: 'STANDARD' });
    expect(merchantFee({ ...base, amount: '100000.00' })).toEqual({ fee: '200.00', bps: 50, reason: 'CAPPED' });
  });

  it('prices a USD receipt through the reference rate: free band, fee and cap in USD', () => {
    const usd = { ...base, currency: 'USD', kesRate: '129.5' };
    // 3.86 USD = KES 499.87 (free); 3.87 USD = KES 501.17.
    expect(merchantFee({ ...usd, amount: '3.86' }).reason).toBe('FREE_BAND');
    expect(merchantFee({ ...usd, amount: '3.87' })).toMatchObject({ fee: '0.01', reason: 'STANDARD' });
    expect(merchantFee({ ...usd, amount: '100.00' })).toEqual({ fee: '0.50', bps: 50, reason: 'STANDARD' });
    // The cap is KES 200 = 1.544.. USD, rounded down to 1.54; 10,000 USD would be 50.
    expect(merchantFee({ ...usd, amount: '10000.00' })).toEqual({ fee: '1.54', bps: 50, reason: 'CAPPED' });
  });

  it('charges the BUSINESS tier 40 bps', () => {
    expect(merchantFee({ ...base, tier: 'BUSINESS', amount: '1000.00' })).toEqual({ fee: '4.00', bps: 40, reason: 'STANDARD' });
  });

  it('charges a FOUNDING merchant nothing until the day it expires, then STARTER', () => {
    const founding = { ...base, tier: 'FOUNDING' as const, amount: '1000.00' };
    expect(merchantFee({ ...founding, foundingUntil: new Date('2027-06-09T00:00:00Z') })).toEqual({ fee: '0.00', bps: 0, reason: 'FOUNDING' });
    expect(merchantFee({ ...founding, foundingUntil: now })).toEqual({ fee: '5.00', bps: 50, reason: 'STANDARD' });
    expect(merchantFee({ ...founding, foundingUntil: new Date('2026-12-08T00:00:00Z') })).toMatchObject({ fee: '5.00' });
    expect(merchantFee({ ...founding, foundingUntil: null })).toMatchObject({ fee: '5.00' });
  });

  it('charges nothing, and says why, when a non-KES receipt has no rate', () => {
    expect(merchantFee({ ...base, currency: 'USD', amount: '1000.00' })).toEqual({ fee: '0.00', bps: 50, reason: 'RATE_UNAVAILABLE' });
  });

  it('works at a crypto currency\'s own decimals', () => {
    // 1 BTC at KES 8,000,000: far above the band; 0.5% is 0.005 BTC, the cap is 200/8e6 = 0.000025 BTC.
    expect(merchantFee({ ...base, currency: 'BTC', kesRate: '8000000', amount: '1.00000000' })).toEqual({ fee: '0.00002500', bps: 50, reason: 'CAPPED' });
  });
});

describe('receiptOf', () => {
  const r = { amount: '1000.00', currency: 'KES', merchantFeeFailedReason: null };
  it('nets the fee off the gross', () => {
    const out = receiptOf({ ...r, merchantFee: '5.00', merchantFeeBps: 50 });
    expect(out).toMatchObject({ gross: { amount: '1000.00' }, fee: { amount: '5.00' }, net: { amount: '995.00' }, feeBps: 50, feeFailed: false });
  });
  it('keeps the whole amount while the fee is undecided or was refused', () => {
    expect(receiptOf({ ...r, merchantFee: null, merchantFeeBps: null })).toMatchObject({ fee: null, net: { amount: '1000.00' } });
    expect(receiptOf({ ...r, merchantFee: null, merchantFeeBps: null, merchantFeeFailedReason: 'INSUFFICIENT_FUNDS' })).toMatchObject({ feeFailed: true, net: { amount: '1000.00' } });
  });
});
