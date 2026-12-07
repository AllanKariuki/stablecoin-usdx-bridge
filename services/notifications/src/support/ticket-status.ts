import { ConflictException } from '@nestjs/common';

export type TicketStatus = 'OPEN' | 'PENDING_CUSTOMER' | 'RESOLVED' | 'CLOSED';
export type TicketEvent = 'CUSTOMER_REPLY' | 'STAFF_REPLY' | 'RESOLVE' | 'CLOSE';

/**
 * The whole status machine. CLOSED is terminal; a customer reply reopens a
 * RESOLVED ticket; a staff reply hands the ball back to the customer.
 */
export function nextStatus(current: TicketStatus, event: TicketEvent): TicketStatus {
  if (current === 'CLOSED') throw new ConflictException('ticket is closed');
  switch (event) {
    case 'CUSTOMER_REPLY':
      return 'OPEN';
    case 'STAFF_REPLY':
      return 'PENDING_CUSTOMER';
    case 'RESOLVE':
      return 'RESOLVED';
    case 'CLOSE':
      return 'CLOSED';
  }
}
