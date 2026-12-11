import { MpesaCharges } from '../src/intents/mpesa-charges.service';
import { mpesaCharge, parseTariff } from '../src/intents/mpesa-tariff';
import { PaymentIntent } from '../src/intents/intents.repository';

const BANDS = parseTariff('T', JSON.stringify([
  { max: '100', fee: '0' },
  { max: '500', fee: '7' },
  { max: '1000', fee: '13' },
]));

describe('mpesaCharge', () => {
  it('uses the first band whose inclusive upper bound covers the amount', () => {
    expect(mpesaCharge(BANDS, '1.00')).toBe('0.00');
    expect(mpesaCharge(BANDS, '100.00')).toBe('0.00');
    expect(mpesaCharge(BANDS, '100.01')).toBe('7.00');
    expect(mpesaCharge(BANDS, '500')).toBe('7.00');
    expect(mpesaCharge(BANDS, '1000.00')).toBe('13.00');
  });

  it('refuses an amount above the last band', () => {
    expect(() => mpesaCharge(BANDS, '1000.01')).toThrow(expect.objectContaining({ response: expect.objectContaining({ code: 'MPESA_AMOUNT_ABOVE_TARIFF' }) }));
  });

  it('charges nothing without a tariff', () => {
    expect(mpesaCharge([], '5000.00')).toBe('0.00');
    expect(parseTariff('T', '')).toEqual([]);
  });

  it('rejects a malformed tariff at parse time', () => {
    expect(() => parseTariff('T', '{"max":"1"}')).toThrow();
    expect(() => parseTariff('T', '[{"max":"100","fee":"0"},{"max":"50","fee":"1"}]')).toThrow(/ascending/);
    expect(() => parseTariff('T', '[{"max":100,"fee":0}]')).toThrow();
  });
});

describe('MpesaCharges promotion', () => {
  const TARIFF_B2C = JSON.stringify([{ max: '100', fee: '11' }, { max: '1000', fee: '25' }]);
  const TARIFF_C2B = JSON.stringify([{ max: '100', fee: '5' }, { max: '1000', fee: '9' }]);
  const FUTURE = new Date(Date.now() + 86_400_000).toISOString();
  const PAST = new Date(Date.now() - 86_400_000).toISOString();

  function charges(env: Record<string, string>) {
    const taken = new Map<string, string>();
    const db = {
      query: jest.fn(async (sql: string, params: string[]) => {
        const key = `${params[0]}|${params[1]}`;
        if (sql.includes('INSERT INTO promo_redemptions')) {
          if (!taken.has(key)) taken.set(key, params[2]);
          return { rows: [{ intent_id: taken.get(key) }] };
        }
        return { rows: taken.has(key) ? [{}] : [] };
      }),
    };
    const config = { get: (k: string) => env[k] };
    return new MpesaCharges(db as never, config as never);
  }
  const on = { MPESA_TARIFF_B2C: TARIFF_B2C, MPESA_TARIFF_C2B: TARIFF_C2B, PROMO_FIRST_ROUND_TRIP_UNTIL: FUTURE, PROMO_FIRST_ROUND_TRIP_MAX_KES: '100' };
  const intent = (id: string, amount: string, party = 'p1') => ({ id, partyId: party, amount }) as PaymentIntent;

  it('waives the B2C charge on a party first withdrawal up to the max, once', async () => {
    const c = charges(on);
    expect(await c.withdrawalFee(intent('i1', '100.00'))).toBe('0.00');
    expect(await c.withdrawalFee(intent('i1', '100.00'))).toBe('0.00'); // a retry of the same intent
    expect(await c.withdrawalFee(intent('i2', '100.00'))).toBe('11.00');
    expect(await c.withdrawalFee(intent('i3', '100.00', 'p2'))).toBe('0.00'); // another party
  });

  it('does not waive, or use up the promo, above the max', async () => {
    const c = charges(on);
    expect(await c.withdrawalFee(intent('i1', '500.00'))).toBe('25.00');
    expect(await c.withdrawalFee(intent('i2', '50.00'))).toBe('0.00');
  });

  it('previews the waiver without claiming it', async () => {
    const c = charges(on);
    expect(await c.preview('withdrawal', '100.00', 'p1')).toEqual({ fee: '0.00', waived: true });
    expect(await c.preview('withdrawal', '100.00', 'p1')).toEqual({ fee: '0.00', waived: true });
    await c.withdrawalFee(intent('i1', '100.00'));
    expect(await c.preview('withdrawal', '100.00', 'p1')).toEqual({ fee: '11.00', waived: false });
    expect(await c.preview('deposit', '100.00', 'p1')).toEqual({ fee: '5.00', waived: false });
  });

  it('credits the C2B charge back on a first top-up up to the max, once', async () => {
    const c = charges(on);
    expect(await c.topupCredit(intent('t1', '100.00'))).toBe('5.00');
    expect(await c.topupCredit(intent('t1', '100.00'))).toBe('5.00'); // retried callback, same ledger key
    expect(await c.topupCredit(intent('t2', '100.00'))).toBeNull();
    expect(await c.topupCredit(intent('t3', '500.00', 'p2'))).toBeNull();
  });

  it('credits nothing when the C2B tariff gives no fee', async () => {
    const c = charges({ ...on, MPESA_TARIFF_C2B: JSON.stringify([{ max: '100', fee: '0' }]) });
    expect(await c.topupCredit(intent('t1', '100.00'))).toBeNull();
  });

  it.each([
    ['unset', ''],
    ['passed', PAST],
  ])('is off when the date is %s', async (_name, until) => {
    const c = charges({ ...on, PROMO_FIRST_ROUND_TRIP_UNTIL: until });
    expect(await c.withdrawalFee(intent('i1', '100.00'))).toBe('11.00');
    expect(await c.topupCredit(intent('t1', '100.00'))).toBeNull();
    expect(await c.preview('withdrawal', '100.00', 'p1')).toEqual({ fee: '11.00', waived: false });
  });

  it('applies no fee and sends none when no tariff is configured', async () => {
    const c = charges({});
    expect(await c.withdrawalFee(intent('i1', '100.00'))).toBeNull();
    expect(await c.preview('withdrawal', '100.00', 'p1')).toEqual({ fee: '0.00', waived: false });
    expect(await c.preview('deposit', '100.00', 'p1')).toEqual({ fee: '0.00', waived: false });
  });
});
