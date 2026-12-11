import { InvoicesController } from '../src/invoices/invoices.controller';

// The metadata key @Public() sets (shared/node/nest-platform service-auth.guard.ts; not exported).
const SERVICE_AUTH_PUBLIC = 'serviceAuth:public';

describe('GET /invoices/pay/:token', () => {
  it('takes no service token: the payer opening a link is not signed in', () => {
    expect(Reflect.getMetadata(SERVICE_AUTH_PUBLIC, InvoicesController.prototype.resolve)).toBe(true);
  });

  it('is the only public invoice route', () => {
    for (const name of ['list', 'get', 'create', 'void', 'pay', 'decline'] as const) {
      expect(Reflect.getMetadata(SERVICE_AUTH_PUBLIC, InvoicesController.prototype[name])).toBeUndefined();
    }
  });
});
