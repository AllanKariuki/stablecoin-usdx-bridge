import { Injectable } from '@nestjs/common';
import { Queryable } from '@damp/nest-platform';
import { DbService } from '../db/db.service';

export type OrderStatus = 'PENDING_HOLD' | 'OPEN' | 'FILLED' | 'CANCELLED' | 'EXPIRED' | 'FAILED';
export type OrderType = 'LIMIT' | 'STOP';

export interface Order {
  id: string;
  partyId: string;
  fromWalletId: string;
  toWalletId: string;
  fromCurrency: string;
  toCurrency: string;
  amount: string;
  type: OrderType;
  triggerRate: string;
  status: OrderStatus;
  holdId: string | null;
  expiresAt: string | null;
  filledRate: string | null;
  filledNet: string | null;
  ledgerTransactionId: string | null;
  failureReason: string | null;
  leaseUntil: string | null;
  fillQuoteId: string | null;
  fillQuoteNet: string | null;
  fillQuoteRate: string | null;
  createdAt: string;
  updatedAt: string;
}

interface OrderRow {
  id: string;
  party_id: string;
  from_wallet_id: string;
  to_wallet_id: string;
  from_currency: string;
  to_currency: string;
  amount: string;
  type: OrderType;
  trigger_rate: string;
  status: OrderStatus;
  hold_id: string | null;
  expires_at: Date | null;
  filled_rate: string | null;
  filled_net: string | null;
  ledger_transaction_id: string | null;
  failure_reason: string | null;
  lease_until: Date | null;
  fill_quote_id: string | null;
  fill_quote_net: string | null;
  fill_quote_rate: string | null;
  created_at: Date;
  updated_at: Date;
}

export type NewOrder = Pick<
  Order,
  'id' | 'partyId' | 'fromWalletId' | 'toWalletId' | 'fromCurrency' | 'toCurrency' | 'amount' | 'type' | 'triggerRate' | 'expiresAt'
> & { clientKey: string | null };

/** The terminal transition an order can take, with the columns it records. */
export interface Settlement {
  status: 'FILLED' | 'CANCELLED' | 'EXPIRED' | 'FAILED';
  filledRate?: string;
  filledNet?: string;
  ledgerTransactionId?: string;
  failureReason?: string;
}

@Injectable()
export class OrdersRepository {
  constructor(private readonly db: DbService) {}

  async insert(o: NewOrder, q: Queryable = this.db): Promise<Order> {
    const { rows } = await q.query(
      `INSERT INTO orders (id, party_id, from_wallet_id, to_wallet_id, from_currency, to_currency, amount, type, trigger_rate, expires_at, client_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`,
      [o.id, o.partyId, o.fromWalletId, o.toWalletId, o.fromCurrency, o.toCurrency, o.amount, o.type, o.triggerRate, o.expiresAt, o.clientKey],
    );
    return toOrder(rows[0] as unknown as OrderRow);
  }

  async findByClientKey(partyId: string, clientKey: string): Promise<Order | null> {
    const { rows } = await this.db.query<OrderRow>('SELECT * FROM orders WHERE party_id = $1 AND client_key = $2', [partyId, clientKey]);
    return rows[0] ? toOrder(rows[0]) : null;
  }

  async find(id: string, partyId: string): Promise<Order | null> {
    const { rows } = await this.db.query<OrderRow>('SELECT * FROM orders WHERE id = $1 AND party_id = $2', [id, partyId]);
    return rows[0] ? toOrder(rows[0]) : null;
  }

  /** Locks the party's order row for the length of the caller's transaction. */
  async lock(id: string, partyId: string, q: Queryable): Promise<Order | null> {
    const { rows } = await q.query('SELECT * FROM orders WHERE id = $1 AND party_id = $2 FOR UPDATE', [id, partyId]);
    return rows[0] ? toOrder(rows[0] as unknown as OrderRow) : null;
  }

  async list(partyId: string, statuses: string[] | null): Promise<Order[]> {
    const { rows } = await this.db.query<OrderRow>(
      `SELECT * FROM orders WHERE party_id = $1 AND ($2::text[] IS NULL OR status = ANY($2))
        ORDER BY created_at DESC LIMIT 200`,
      [partyId, statuses],
    );
    return rows.map(toOrder);
  }

  /**
   * Claims live orders on a lease (the outbox relay's claim shape), so every
   * pricing replica can run an executor and no order is worked twice. Cancel
   * refuses while the lease is held.
   */
  async claim(limit: number, leaseSeconds: number): Promise<Order[]> {
    const { rows } = await this.db.query<OrderRow>(
      `UPDATE orders SET lease_until = now() + make_interval(secs => $2)
        WHERE id IN (
              SELECT id FROM orders
               WHERE status IN ('PENDING_HOLD', 'OPEN') AND (lease_until IS NULL OR lease_until < now())
               ORDER BY created_at
               FOR UPDATE SKIP LOCKED
               LIMIT $1)
      RETURNING *`,
      [limit, leaseSeconds],
    );
    return rows.map(toOrder);
  }

  async releaseLease(id: string): Promise<void> {
    await this.db.query('UPDATE orders SET lease_until = NULL WHERE id = $1', [id]);
  }

  async setFillQuote(id: string, quoteId: string, net: string, rate: string): Promise<void> {
    await this.db.query('UPDATE orders SET fill_quote_id = $2, fill_quote_net = $3, fill_quote_rate = $4 WHERE id = $1', [id, quoteId, net, rate]);
  }

  async clearFillQuote(id: string): Promise<void> {
    await this.db.query('UPDATE orders SET fill_quote_id = NULL, fill_quote_net = NULL, fill_quote_rate = NULL WHERE id = $1', [id]);
  }

  async open(id: string, holdId: string): Promise<Order | null> {
    const { rows } = await this.db.query<OrderRow>(
      `UPDATE orders SET status = 'OPEN', hold_id = $2, updated_at = now()
        WHERE id = $1 AND status = 'PENDING_HOLD' RETURNING *`,
      [id, holdId],
    );
    return rows[0] ? toOrder(rows[0]) : null;
  }

  /** Moves a live order to its terminal state; null if something else got there first. */
  async settle(id: string, s: Settlement, q: Queryable = this.db): Promise<Order | null> {
    const { rows } = await q.query(
      `UPDATE orders SET status = $2, filled_rate = $3, filled_net = $4, ledger_transaction_id = $5,
              failure_reason = $6, lease_until = NULL, updated_at = now()
        WHERE id = $1 AND status IN ('PENDING_HOLD', 'OPEN') RETURNING *`,
      [id, s.status, s.filledRate ?? null, s.filledNet ?? null, s.ledgerTransactionId ?? null, s.failureReason ?? null],
    );
    return rows[0] ? toOrder(rows[0] as unknown as OrderRow) : null;
  }
}

function toOrder(r: OrderRow): Order {
  return {
    id: r.id,
    partyId: r.party_id,
    fromWalletId: r.from_wallet_id,
    toWalletId: r.to_wallet_id,
    fromCurrency: r.from_currency,
    toCurrency: r.to_currency,
    amount: r.amount,
    type: r.type,
    triggerRate: r.trigger_rate,
    status: r.status,
    holdId: r.hold_id,
    expiresAt: r.expires_at?.toISOString() ?? null,
    filledRate: r.filled_rate,
    filledNet: r.filled_net,
    ledgerTransactionId: r.ledger_transaction_id,
    failureReason: r.failure_reason,
    leaseUntil: r.lease_until?.toISOString() ?? null,
    fillQuoteId: r.fill_quote_id,
    fillQuoteNet: r.fill_quote_net,
    fillQuoteRate: r.fill_quote_rate,
    createdAt: r.created_at.toISOString(),
    updatedAt: r.updated_at.toISOString(),
  };
}
