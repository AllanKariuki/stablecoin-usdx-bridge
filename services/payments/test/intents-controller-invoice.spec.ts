import { IntentsController } from '../src/intents/intents.controller';

describe('POST /payment-intents', () => {
  it('ignores a caller-supplied invoiceId, so a transfer cannot mark an invoice paid', async () => {
    const create = jest.fn(async () => ({ id: 'pi_1', rail: 'stub', status: 'PENDING' }));
    const controller = new IntentsController({ create } as never, {} as never, {} as never, {} as never, {} as never, {} as never);
    await controller
      .create('party_1', 'idem-1', { direction: 'TRANSFER', amount: '0.01', currency: 'USD', invoiceId: 'inv_victim' } as never)
      .catch(() => undefined); // render() of the stub intent is not under test
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ invoiceId: undefined, amount: '0.01' }));
  });
});
