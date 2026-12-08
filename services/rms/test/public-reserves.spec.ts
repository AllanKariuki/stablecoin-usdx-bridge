import { PublicReservesController } from '../src/reserves/public-reserves.controller';

const attestation = { currency: 'USD', backing: '1000.00', as_of: new Date('2026-12-01T00:00:00Z') };

function make(openBreaks: unknown[]) {
  const ledger = {
    reserveStatus: jest.fn(async () => ({
      open_breaks: openBreaks,
      last_run: { id: 'run_1', status: 'OK', started_at: '2026-12-01T00:00:00Z' },
    })),
  };
  const db = { query: jest.fn(async () => ({ rows: [attestation] })) };
  return { ledger, db, controller: new PublicReservesController(ledger as never, db as never) };
}

describe('GET /public/reserves', () => {
  it('returns the latest published reserve per currency when reconciliation is clean', async () => {
    const { controller } = make([]);
    expect(await controller.reserves()).toMatchObject({
      status: 'OK',
      currencies: [
        { currency: 'USD', reserve: { amount: '1000.00' }, asOf: '2026-12-01T00:00:00.000Z', reconciliation: 'OK', healthy: true },
      ],
    });
  });

  it('withholds every balance while a break is open', async () => {
    const { controller, db } = make([{ id: 'b1', leg: 'C', code: 'DRIFT' }]);
    const body = await controller.reserves();
    expect(body).toMatchObject({ status: 'UNDER_REVIEW', message: expect.any(String) });
    expect(JSON.stringify(body)).not.toContain('1000');
    expect(db.query).not.toHaveBeenCalled();
  });

  it('serves from cache for 60 s', async () => {
    const { controller, ledger } = make([]);
    await controller.reserves();
    await controller.reserves();
    expect(ledger.reserveStatus).toHaveBeenCalledTimes(1);
  });
});
