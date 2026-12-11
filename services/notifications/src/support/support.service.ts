import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DbService } from '../db/db.service';
import { DeliveryService } from '../delivery/delivery.service';
import { TicketEvent, TicketStatus, nextStatus } from './ticket-status';

export const CATEGORIES = ['ACCOUNT', 'PAYMENT', 'WALLET', 'VERIFICATION', 'OTHER'];
const STATUSES: TicketStatus[] = ['OPEN', 'PENDING_CUSTOMER', 'RESOLVED', 'CLOSED'];

interface TicketRow {
  id: string;
  party_id: string;
  subject: string;
  category: string;
  transaction_ref: string | null;
  status: TicketStatus;
  assignee: string | null;
  created_at: Date;
  updated_at: Date;
}

const ticketView = (r: TicketRow) => ({
  id: r.id,
  partyId: r.party_id,
  subject: r.subject,
  category: r.category,
  transactionRef: r.transaction_ref,
  status: r.status,
  assignee: r.assignee,
  createdAt: r.created_at.toISOString(),
  updatedAt: r.updated_at.toISOString(),
});

export function validBody(body: unknown): string {
  if (typeof body !== 'string' || body.trim().length < 1 || body.length > 5000) {
    throw new BadRequestException('body must be 1-5000 characters');
  }
  return body.trim();
}

@Injectable()
export class SupportService {
  private readonly logger = new Logger(SupportService.name);

  constructor(
    private readonly db: DbService,
    private readonly delivery: DeliveryService,
  ) {}

  async create(partyId: string, input: { subject: string; category: string; body: string; transactionRef?: string }) {
    const subject = typeof input?.subject === 'string' ? input.subject.trim() : '';
    if (subject.length < 3 || subject.length > 120) throw new BadRequestException('subject must be 3-120 characters');
    if (!CATEGORIES.includes(input.category)) {
      throw new BadRequestException(`category must be one of ${CATEGORIES.join(', ')}`);
    }
    const body = validBody(input.body);
    const ref = typeof input.transactionRef === 'string' && input.transactionRef.trim() ? input.transactionRef.trim() : null;
    if (ref && ref.length > 120) throw new BadRequestException('transactionRef must be at most 120 characters');

    const id = `tkt_${randomUUID()}`;
    const { rows } = await this.db.query<TicketRow>(
      `INSERT INTO support_tickets (id, party_id, subject, category, transaction_ref)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [id, partyId, subject, input.category, ref],
    );
    await this.addMessage(id, partyId, 'CUSTOMER', body);
    return ticketView(rows[0]);
  }

  async listOwn(partyId: string) {
    const { rows } = await this.db.query<TicketRow>(
      'SELECT * FROM support_tickets WHERE party_id = $1 ORDER BY updated_at DESC LIMIT 200',
      [partyId],
    );
    return { tickets: rows.map(ticketView) };
  }

  async queue(staffId: string, status?: string, assigned?: string) {
    if (status && !STATUSES.includes(status as TicketStatus)) throw new BadRequestException('unknown status');
    const { rows } = await this.db.query<TicketRow>(
      `SELECT * FROM support_tickets
        WHERE ($1::text IS NULL OR status = $1)
          AND (CASE $2 WHEN 'me' THEN assignee = $3 WHEN 'unassigned' THEN assignee IS NULL ELSE TRUE END)
        ORDER BY updated_at DESC LIMIT 200`,
      [status || null, assigned ?? 'any', staffId],
    );
    return { tickets: rows.map(ticketView) };
  }

  /** `partyId` scopes the lookup to the owner; omitted for staff. A foreign ticket is a 404, not a 403. */
  async get(ticketId: string, partyId?: string) {
    const ticket = await this.load(ticketId, partyId);
    const { rows } = await this.db.query<{ id: string; author_party_id: string; author_kind: string; body: string; created_at: Date }>(
      'SELECT id, author_party_id, author_kind, body, created_at FROM support_messages WHERE ticket_id = $1 ORDER BY created_at, id',
      [ticketId],
    );
    return {
      ticket: ticketView(ticket),
      messages: rows.map((m) => ({
        id: m.id,
        authorPartyId: m.author_party_id,
        authorKind: m.author_kind,
        body: m.body,
        createdAt: m.created_at.toISOString(),
      })),
    };
  }

  async customerReply(partyId: string, ticketId: string, body: unknown) {
    return this.transition(await this.load(ticketId, partyId), 'CUSTOMER_REPLY', partyId, validBody(body));
  }

  async close(partyId: string, ticketId: string) {
    return this.transition(await this.load(ticketId, partyId), 'CLOSE', partyId);
  }

  async assign(staffId: string, ticketId: string) {
    await this.load(ticketId);
    const { rows } = await this.db.query<TicketRow>(
      'UPDATE support_tickets SET assignee = $2, updated_at = now() WHERE id = $1 RETURNING *',
      [ticketId, staffId],
    );
    return ticketView(rows[0]);
  }

  async staffReply(staffId: string, ticketId: string, body: unknown) {
    const ticket = await this.load(ticketId);
    const text = validBody(body);
    const out = await this.transition(ticket, 'STAFF_REPLY', staffId, text);
    try {
      await this.delivery.notify({
        event: 'support.reply',
        partyId: ticket.party_id,
        payload: { ticketId, subject: ticket.subject, preview: text.slice(0, 200) },
        dedupeKey: `support:${out.messageId}`,
      });
    } catch (err) {
      // The reply is already recorded; a failed notification must not fail it.
      this.logger.warn(`support.reply notify failed for ${ticketId}: ${String(err)}`);
    }
    return out;
  }

  async resolve(staffId: string, ticketId: string) {
    return this.transition(await this.load(ticketId), 'RESOLVE', staffId);
  }

  private async load(ticketId: string, partyId?: string): Promise<TicketRow> {
    const { rows } = await this.db.query<TicketRow>(
      'SELECT * FROM support_tickets WHERE id = $1 AND ($2::text IS NULL OR party_id = $2)',
      [ticketId, partyId ?? null],
    );
    if (!rows[0]) throw new NotFoundException('no such ticket');
    return rows[0];
  }

  private async addMessage(ticketId: string, authorId: string, kind: 'CUSTOMER' | 'STAFF' | 'SYSTEM', body: string) {
    const id = `msg_${randomUUID()}`;
    await this.db.query(
      'INSERT INTO support_messages (id, ticket_id, author_party_id, author_kind, body) VALUES ($1,$2,$3,$4,$5)',
      [id, ticketId, authorId, kind, body],
    );
    return id;
  }

  private async transition(ticket: TicketRow, event: TicketEvent, authorId: string, body?: string) {
    const next = nextStatus(ticket.status, event);
    // Compare-and-set on the status we validated against, so a close that
    // lands first can't be overwritten by a reply racing it.
    const { rows } = await this.db.query<TicketRow>(
      'UPDATE support_tickets SET status = $2, updated_at = now() WHERE id = $1 AND status = $3 RETURNING *',
      [ticket.id, next, ticket.status],
    );
    if (!rows[0]) throw new ConflictException('ticket changed meanwhile; reload and try again');
    const messageId = body
      ? await this.addMessage(ticket.id, authorId, event === 'STAFF_REPLY' ? 'STAFF' : 'CUSTOMER', body)
      : undefined;
    if (next !== ticket.status) {
      await this.addMessage(ticket.id, 'system', 'SYSTEM', `Status changed to ${next}`);
    }
    return { ticket: ticketView(rows[0]), messageId };
  }
}
