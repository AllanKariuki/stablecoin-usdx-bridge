import { decimalsFor, PRICEABLE_CURRENCIES, toMoney } from '../src/money/money';

describe('USDT', () => {
  it('is a 6-decimal, priceable currency', () => {
    expect(decimalsFor('USDT')).toBe(6);
    expect(PRICEABLE_CURRENCIES).toContain('USDT');
    expect(toMoney('12.5', 'USDT')).toMatchObject({ amount: '12.500000', currency: 'USDT', decimals: 6 });
  });
});
