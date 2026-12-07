import { get, post } from './client';

/**
 * Limit and stop orders (trading slice): services/pricing's /orders, proxied
 * by bff, whose wire shape is snake_case — mapped to the camelCase every
 * other api module speaks. `triggerRate` is units of the to currency per one
 * from currency; a LIMIT fills at or above it, a STOP at or below.
 */
export type OrderType = 'LIMIT' | 'STOP';
export type OrderStatus = 'PENDING_HOLD' | 'OPEN' | 'FILLED' | 'CANCELLED' | 'EXPIRED' | 'FAILED';

export interface Order {
  id: string;
  fromWalletId: string;
  toWalletId: string;
  fromCurrency: string;
  toCurrency: string;
  /** From-side decimal string. */
  amount: string;
  type: OrderType;
  triggerRate: string;
  status: OrderStatus;
  /** null: good till cancelled. */
  expiresAt: string | null;
  /** Effective rate after spread, and what landed in the to wallet. */
  filledRate: string | null;
  filledNet: string | null;
  ledgerTransactionId: string | null;
  failureReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PlaceOrderInput {
  fromWalletId: string;
  toWalletId: string;
  fromCurrency: string;
  toCurrency: string;
  amount: string;
  type: OrderType;
  triggerRate: string;
  expiresAt?: string;
}

interface OrderWire {
  id: string;
  from_wallet_id: string;
  to_wallet_id: string;
  from_currency: string;
  to_currency: string;
  amount: string;
  type: OrderType;
  trigger_rate: string;
  status: OrderStatus;
  expires_at: string | null;
  filled_rate: string | null;
  filled_net: string | null;
  ledger_transaction_id: string | null;
  failure_reason: string | null;
  created_at: string;
  updated_at: string;
}

const toOrder = (o: OrderWire): Order => ({
  id: o.id,
  fromWalletId: o.from_wallet_id,
  toWalletId: o.to_wallet_id,
  fromCurrency: o.from_currency,
  toCurrency: o.to_currency,
  amount: o.amount,
  type: o.type,
  triggerRate: o.trigger_rate,
  status: o.status,
  expiresAt: o.expires_at,
  filledRate: o.filled_rate,
  filledNet: o.filled_net,
  ledgerTransactionId: o.ledger_transaction_id,
  failureReason: o.failure_reason,
  createdAt: o.created_at,
  updatedAt: o.updated_at,
});

export const ordersApi = {
  /** The funds are held the moment this returns an OPEN order; an unaffordable one is refused (409 INSUFFICIENT_FUNDS). */
  place: async (input: PlaceOrderInput) =>
    toOrder(
      await post<OrderWire>('/orders', {
        from_wallet_id: input.fromWalletId,
        to_wallet_id: input.toWalletId,
        from_currency: input.fromCurrency,
        to_currency: input.toCurrency,
        amount: input.amount,
        type: input.type,
        trigger_rate: input.triggerRate,
        expires_at: input.expiresAt,
      }),
    ),
  /** `status` is one status or a comma-separated list, e.g. 'OPEN' or 'FILLED,CANCELLED'. */
  list: async (status?: string) => (await get<{ orders: OrderWire[] }>('/orders', { status })).orders.map(toOrder),
  cancel: async (orderId: string) => toOrder(await post<OrderWire>(`/orders/${encodeURIComponent(orderId)}/cancel`)),
};
