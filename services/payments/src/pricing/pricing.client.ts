import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PlatformException, ServiceTokenClient } from '@damp/nest-platform';

interface BoardEntry {
  currency: string;
  rate: string | null;
  status: 'OK' | 'STALE' | 'TRIPPED';
}

/**
 * payments' read of pricing's indicative rates board (GET /rates, svc-payments
 * holds pricing.read). It is a reference rate, not a trade: nothing is quoted,
 * pinned or booked, which is why paying an invoice in an alternative currency
 * through it carries no spread.
 */
@Injectable()
export class PricingClient {
  private readonly baseUrl: string;

  constructor(
    config: ConfigService,
    private readonly serviceTokens: ServiceTokenClient,
  ) {
    this.baseUrl = (config.get<string>('PRICING_URL', { infer: true }) ?? '').replace(/\/$/, '');
  }

  /**
   * How many `quote` one `base` buys, as pricing's decimal string. A pair the
   * board marks STALE or TRIPPED is refused: the board keeps listing those
   * with a null rate precisely so a caller can't mistake silence for a price.
   */
  async rate(base: string, quote: string): Promise<string> {
    if (!this.baseUrl) {
      throw new PlatformException(HttpStatus.SERVICE_UNAVAILABLE, 'PRICING_UNAVAILABLE', 'pricing is not configured');
    }
    let board: { entries: BoardEntry[] };
    try {
      const res = await fetch(`${this.baseUrl}/rates?base=${encodeURIComponent(base)}`, {
        headers: { Authorization: `Bearer ${await this.serviceTokens.accessToken()}` },
      });
      if (!res.ok) throw new Error(`pricing GET /rates returned ${res.status}`);
      board = (await res.json()) as { entries: BoardEntry[] };
    } catch (err) {
      throw new PlatformException(
        HttpStatus.SERVICE_UNAVAILABLE,
        'PRICING_UNAVAILABLE',
        `could not read the reference rate: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    const entry = board.entries.find((e) => e.currency === quote.toUpperCase());
    if (!entry || entry.status !== 'OK' || !entry.rate) {
      throw new PlatformException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'RATE_UNAVAILABLE',
        `the ${base}/${quote} reference rate is ${entry?.status ?? 'not quoted'}; try again shortly or pay in ${base}`,
      );
    }
    return entry.rate;
  }
}
