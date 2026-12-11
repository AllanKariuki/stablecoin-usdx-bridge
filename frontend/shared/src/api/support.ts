import { get, post } from './client';

/** Support tickets in services/notifications, via bff. Shapes mirror support.service.ts. */
export type TicketStatus = 'OPEN' | 'PENDING_CUSTOMER' | 'RESOLVED' | 'CLOSED';
export type TicketCategory = 'ACCOUNT' | 'PAYMENT' | 'WALLET' | 'VERIFICATION' | 'OTHER';

export const TICKET_CATEGORIES: Array<{ value: TicketCategory; label: string }> = [
  { value: 'ACCOUNT', label: 'My account' },
  { value: 'PAYMENT', label: 'A payment' },
  { value: 'WALLET', label: 'A wallet' },
  { value: 'VERIFICATION', label: 'Verification' },
  { value: 'OTHER', label: 'Something else' },
];

export interface Ticket {
  id: string;
  partyId: string;
  subject: string;
  category: TicketCategory;
  transactionRef: string | null;
  status: TicketStatus;
  assignee: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TicketMessage {
  id: string;
  authorPartyId: string;
  authorKind: 'CUSTOMER' | 'STAFF' | 'SYSTEM';
  body: string;
  createdAt: string;
}

export interface TicketThread {
  ticket: Ticket;
  messages: TicketMessage[];
}

export interface NewTicket {
  subject: string;
  category: TicketCategory;
  body: string;
  transactionRef?: string;
}

const id = encodeURIComponent;

export const supportApi = {
  // Customer
  tickets: async () => (await get<{ tickets: Ticket[] }>('/support/tickets')).tickets,
  createTicket: (input: NewTicket) => post<Ticket>('/support/tickets', input),
  ticket: (ticketId: string) => get<TicketThread>(`/support/tickets/${id(ticketId)}`),
  reply: (ticketId: string, body: string) => post<{ ticket: Ticket }>(`/support/tickets/${id(ticketId)}/messages`, { body }),
  close: (ticketId: string) => post<{ ticket: Ticket }>(`/support/tickets/${id(ticketId)}/close`),

  // Staff
  queue: async (status?: TicketStatus, assigned: 'me' | 'unassigned' | 'any' = 'any') =>
    (await get<{ tickets: Ticket[] }>('/support/queue', { status, assigned })).tickets,
  queueTicket: (ticketId: string) => get<TicketThread>(`/support/queue/${id(ticketId)}`),
  assign: (ticketId: string) => post<Ticket>(`/support/queue/${id(ticketId)}/assign`),
  staffReply: (ticketId: string, body: string) => post<{ ticket: Ticket }>(`/support/queue/${id(ticketId)}/messages`, { body }),
  resolve: (ticketId: string) => post<{ ticket: Ticket }>(`/support/queue/${id(ticketId)}/resolve`),
};
