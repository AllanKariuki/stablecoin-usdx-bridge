import { ConflictException } from '@nestjs/common';
import { nextStatus } from '../src/support/ticket-status';

describe('ticket status machine', () => {
  it('customer reply opens, and reopens a resolved ticket', () => {
    expect(nextStatus('OPEN', 'CUSTOMER_REPLY')).toBe('OPEN');
    expect(nextStatus('PENDING_CUSTOMER', 'CUSTOMER_REPLY')).toBe('OPEN');
    expect(nextStatus('RESOLVED', 'CUSTOMER_REPLY')).toBe('OPEN');
  });

  it('staff reply waits on the customer; resolve and close are terminal-ish', () => {
    expect(nextStatus('OPEN', 'STAFF_REPLY')).toBe('PENDING_CUSTOMER');
    expect(nextStatus('OPEN', 'RESOLVE')).toBe('RESOLVED');
    expect(nextStatus('RESOLVED', 'CLOSE')).toBe('CLOSED');
  });

  it.each(['CUSTOMER_REPLY', 'STAFF_REPLY', 'RESOLVE', 'CLOSE'] as const)('rejects %s on a closed ticket', (event) => {
    expect(() => nextStatus('CLOSED', event)).toThrow(ConflictException);
  });
});
