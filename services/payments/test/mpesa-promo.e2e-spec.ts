import { randomUUID } from 'node:crypto';
import { DbService } from '../src/db/db.service';
import { PaymentIntent } from '../src/intents/intents.repository';
import { MpesaCharges } from '../src/intents/mpesa-charges.service';

/** The first-round-trip claims against a real Postgres: the unique key is what makes them once-per-party. */
const TEST_DATABASE_URL =
  process.env.PAYMENTS_TEST_DATABASE_URL ?? 'postgres://payments:payments@localhost:55433/payments_test?sslmode=disable';

describe('M-Pesa first-round-trip promotion (real Postgres)', () => {
  let db: DbService;
  let charges: MpesaCharges;

  beforeAll(async () => {
    const values: Record<string, string> = {
      DATABASE_URL: TEST_DATABASE_URL,
      MPESA_TARIFF_B2C: '[{"max":"100","fee":"11"},{"max":"1000","fee":"25"}]',
      MPESA_TARIFF_C2B: '[{"max":"100","fee":"5"},{"max":"1000","fee":"9"}]',
      PROMO_FIRST_ROUND_TRIP_UNTIL: new Date(Date.now() + 86_400_000).toISOString(),
      PROMO_FIRST_ROUND_TRIP_MAX_KES: '100',
    };
    const config = { get: (k: string) => values[k] } as never;
    db = new DbService(config);
    await db.onModuleInit();
    charges = new MpesaCharges(db, config);
  });

  afterAll(async () => {
    await db.onModuleDestroy();
  });

  const intent = (id: string, party: string, amount = '100.00') => ({ id, partyId: party, amount }) as PaymentIntent;

  it('waives only the first of racing withdrawals, and tops up credit once', async () => {
    const party = `party_${randomUUID()}`;
    const fees = await Promise.all(['a', 'b', 'c'].map((id) => charges.withdrawalFee(intent(id + party, party))));
    expect(fees.filter((f) => f === '0.00')).toHaveLength(1);
    expect(fees.filter((f) => f === '11.00')).toHaveLength(2);

    const credits = await Promise.all(['a', 'b', 'c'].map((id) => charges.topupCredit(intent(id + party, party))));
    expect(credits.filter((c) => c === '5.00')).toHaveLength(1);
    expect(credits.filter((c) => c === null)).toHaveLength(2);
    expect(await charges.preview('withdrawal', '100.00', party)).toEqual({ fee: '11.00', waived: false });
  });
});
