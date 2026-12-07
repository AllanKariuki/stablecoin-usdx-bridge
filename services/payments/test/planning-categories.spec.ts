import { categoryOf } from '../src/planning/categories';

const base = { direction: 'WITHDRAWAL', merchantId: null, invoiceId: null, beneficiaryId: null };

describe('categoryOf', () => {
  it.each(['UTILITIES', 'AIRTIME', 'INTERNET_TV', 'STREAMING', 'SHOPPING', 'EDUCATION', 'GOVERNMENT', 'OTHER'])(
    'maps merchant category %s onto itself',
    (category) => {
      expect(categoryOf({ ...base, merchantId: 'mer_1' }, { category })).toBe(category);
    },
  );

  it('files invoice payments under BILLS', () => {
    expect(categoryOf({ ...base, direction: 'TRANSFER', invoiceId: 'inv_1' })).toBe('BILLS');
  });

  it('files wallet beneficiary transfers under TRANSFERS', () => {
    expect(categoryOf({ ...base, direction: 'TRANSFER', beneficiaryId: 'ben_1' })).toBe('TRANSFERS');
  });

  it('files withdrawals to own bank or mobile under CASH_OUT', () => {
    expect(categoryOf(base)).toBe('CASH_OUT');
  });

  it('falls back to OTHER', () => {
    expect(categoryOf({ ...base, direction: 'TRANSFER' })).toBe('OTHER');
  });
});
