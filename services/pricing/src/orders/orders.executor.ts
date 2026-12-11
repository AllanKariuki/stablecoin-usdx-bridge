import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Order, OrdersRepository } from './orders.repository';
import { OrdersService } from './orders.service';

/** How long a claimed order is hidden from other executors (and from cancel) while one works it. */
const LEASE_SECONDS = 60;
const BATCH_SIZE = 20;

/**
 * Walks live orders on a timer: claims them on a lease, then lets
 * OrdersService expire, fill or leave each. Same shape as payments'
 * ConversionPoller: setInterval + unref, one drain at a time per process.
 */
@Injectable()
export class OrdersExecutor implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OrdersExecutor.name);
  private readonly intervalSeconds: number;
  private timer: NodeJS.Timeout | null = null;

  /** One drain at a time per process; a kick during a drain asks for another pass. */
  private draining: Promise<void> | null = null;
  private again = false;

  constructor(
    private readonly orders: OrdersRepository,
    private readonly service: OrdersService,
    config: ConfigService,
  ) {
    this.intervalSeconds = Number(config.get('ORDER_POLL_SECONDS', { infer: true }) ?? 5);
  }

  onModuleInit(): void {
    this.timer = setInterval(() => this.kick(), this.intervalSeconds * 1000);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Asks for a drain soon. Never throws, never blocks the caller. */
  kick(): void {
    void this.drain().catch((err) => this.logger.error(`order poll failed: ${err instanceof Error ? err.message : String(err)}`));
  }

  /** Works every claimable order once. Resolves when this process has no drain running. */
  async drain(): Promise<void> {
    if (this.draining) {
      this.again = true;
      return this.draining;
    }
    this.draining = (async () => {
      try {
        do {
          this.again = false;
          let batch: Order[];
          do {
            batch = await this.orders.claim(BATCH_SIZE, LEASE_SECONDS);
            for (const order of batch) {
              try {
                await this.service.work(order);
              } catch (err) {
                // Left as it was (lease cleared by work); the next pass retries.
                this.logger.warn(`order ${order.id} not advanced: ${err instanceof Error ? err.message : String(err)}`);
              }
            }
          } while (batch.length === BATCH_SIZE);
        } while (this.again);
      } finally {
        this.draining = null;
      }
    })();
    return this.draining;
  }
}
