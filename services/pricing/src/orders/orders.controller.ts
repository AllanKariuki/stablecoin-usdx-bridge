import { BadRequestException, Body, Controller, Get, Headers, Param, Post, Query } from '@nestjs/common';
import { RequireServiceRole } from '@damp/nest-platform';
import { CurrentParty } from '../auth/actor.decorator';
import { Order } from './orders.repository';
import { OrdersService } from './orders.service';

/**
 * The customer's limit and stop orders. svc-bff proxies these under its own
 * service token and forwards the party in X-User-Id; every row is scoped to
 * that party, so another party's order id is a 404.
 */
@Controller('orders')
export class OrdersController {
  constructor(private readonly service: OrdersService) {}

  @Post()
  @RequireServiceRole('pricing.user-proxy')
  async place(
    @CurrentParty() party: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body()
    body: {
      from_wallet_id?: unknown;
      to_wallet_id?: unknown;
      from_currency?: unknown;
      to_currency?: unknown;
      amount?: unknown;
      type?: unknown;
      trigger_rate?: unknown;
      expires_at?: unknown;
    },
  ) {
    const { from_wallet_id, to_wallet_id, from_currency, to_currency, amount, type, trigger_rate, expires_at } = body;
    if (
      typeof from_wallet_id !== 'string' ||
      typeof to_wallet_id !== 'string' ||
      typeof from_currency !== 'string' ||
      typeof to_currency !== 'string' ||
      typeof amount !== 'string' ||
      typeof type !== 'string' ||
      typeof trigger_rate !== 'string'
    ) {
      throw new BadRequestException(
        'body needs string fields: from_wallet_id, to_wallet_id, from_currency, to_currency, amount, type, trigger_rate',
      );
    }
    if (expires_at !== undefined && expires_at !== null && typeof expires_at !== 'string') {
      throw new BadRequestException('expires_at must be an ISO time string when present');
    }
    return toView(
      await this.service.place(party, {
        fromWalletId: from_wallet_id,
        toWalletId: to_wallet_id,
        fromCurrency: from_currency,
        toCurrency: to_currency,
        amount,
        type,
        triggerRate: trigger_rate,
        expiresAt: expires_at,
      }, idempotencyKey || undefined),
    );
  }

  @Get()
  @RequireServiceRole('pricing.user-proxy')
  async list(@CurrentParty() party: string, @Query('status') status?: string) {
    return { orders: (await this.service.list(party, status)).map(toView) };
  }

  @Get(':orderId')
  @RequireServiceRole('pricing.user-proxy')
  async get(@CurrentParty() party: string, @Param('orderId') orderId: string) {
    return toView(await this.service.get(party, orderId));
  }

  @Post(':orderId/cancel')
  @RequireServiceRole('pricing.user-proxy')
  async cancel(@CurrentParty() party: string, @Param('orderId') orderId: string) {
    return toView(await this.service.cancel(party, orderId));
  }
}

function toView(o: Order) {
  return {
    id: o.id,
    from_wallet_id: o.fromWalletId,
    to_wallet_id: o.toWalletId,
    from_currency: o.fromCurrency,
    to_currency: o.toCurrency,
    amount: o.amount,
    type: o.type,
    trigger_rate: o.triggerRate,
    status: o.status,
    expires_at: o.expiresAt,
    filled_rate: o.filledRate,
    filled_net: o.filledNet,
    ledger_transaction_id: o.ledgerTransactionId,
    failure_reason: o.failureReason,
    created_at: o.createdAt,
    updated_at: o.updatedAt,
  };
}
