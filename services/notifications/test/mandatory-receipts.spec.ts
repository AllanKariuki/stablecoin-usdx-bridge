import { BadRequestException } from '@nestjs/common';
import { NotificationsController } from '../src/notifications.controller';
import { DeliveryService } from '../src/delivery/delivery.service';

/**
 * A customer can mute most things, but never the in-app receipt that their
 * money moved: the server must hold that line, not only the UI.
 */
describe('mandatory receipts', () => {
  const query = jest.fn();
  const db = { query } as never;

  beforeEach(() => query.mockReset());

  it('isEnabled ignores a stored override for a mandatory pair', async () => {
    query.mockResolvedValue({ rows: [{ enabled: false }] });
    const delivery = new DeliveryService(db, {} as never, {} as never, {} as never);
    const isEnabled = (event: string, channel: string) =>
      (delivery as unknown as { isEnabled: (p: string, e: string, c: string) => Promise<boolean> }).isEnabled(
        'p1',
        event,
        channel,
      );

    await expect(isEnabled('payment.settled', 'IN_APP')).resolves.toBe(true);
    // The same override still suppresses a pair that is not mandatory.
    await expect(isEnabled('payment.settled', 'EMAIL')).resolves.toBe(false);
  });

  it('rejects disabling a mandatory pair and accepts disabling another', async () => {
    query.mockResolvedValue({ rows: [] });
    const controller = new NotificationsController(db, {} as never, {} as never);

    await expect(
      controller.setPreference('p1', { event: 'payment.failed', channel: 'IN_APP', enabled: false }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      controller.setPreference('p1', { event: 'payment.failed', channel: 'IN_APP', enabled: true }),
    ).resolves.toMatchObject({ enabled: true });
    await expect(
      controller.setPreference('p1', { event: 'payment.failed', channel: 'EMAIL', enabled: false }),
    ).resolves.toMatchObject({ enabled: false });
  });

  it('rejects a malformed body', async () => {
    const controller = new NotificationsController(db, {} as never, {} as never);
    await expect(
      controller.setPreference('p1', { event: '', channel: 'IN_APP', enabled: true }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      controller.setPreference('p1', { event: 'x', channel: 'PIGEON', enabled: true }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
