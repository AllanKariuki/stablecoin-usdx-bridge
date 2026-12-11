import { describe, expect, it } from 'vitest';
import { parsePayCode } from '../lib/payCode';

const origin = 'https://app.damp.test';
const parse = (raw: string) => parsePayCode(raw, origin);

describe('parsePayCode', () => {
  it('accepts a pay link', () => {
    expect(parse(`${origin}/pay/abc_DEF-123`)).toBe('/pay/abc_DEF-123');
  });

  it('accepts a merchant link', () => {
    expect(parse(` ${origin}/bills?merchant=mer_1234-abcd `)).toBe('/bills?merchant=mer_1234-abcd');
  });

  it('rejects a foreign origin', () => {
    expect(parse('https://evil.test/pay/abc')).toBeNull();
    expect(parse('https://app.damp.test.evil.test/pay/abc')).toBeNull();
  });

  it('rejects javascript: and non-URLs', () => {
    expect(parse('javascript:alert(1)')).toBeNull();
    expect(parse('/pay/abc')).toBeNull();
    expect(parse('')).toBeNull();
  });

  it('rejects other paths and a bills link without a merchant', () => {
    expect(parse(`${origin}/wallets`)).toBeNull();
    expect(parse(`${origin}/pay/abc/extra`)).toBeNull();
    expect(parse(`${origin}/bills`)).toBeNull();
    expect(parse(`${origin}/bills?merchant=a%20b`)).toBeNull();
  });
});
