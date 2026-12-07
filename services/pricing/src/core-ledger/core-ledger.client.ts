import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ServiceTokenClient } from '@damp/nest-platform';

/** The subset of core-ledger's POST /fx/quotes response pricing reads. */
export interface LedgerQuote {
  id: string;
  base_currency: string;
  quote_currency: string;
  rate: string;
  spread_bps: number;
  from_amount: string;
  party_id: string;
  expires_at: string;
}

/** A non-2xx answer from core-ledger, with its error envelope's code. */
export class LedgerError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'LedgerError';
  }
}

/** The subset of core-ledger's hold response pricing reads. */
export interface LedgerHold {
  id: string;
  wallet_id: string;
  user_id: string;
  currency: string;
  amount: string;
  remaining: string;
  status: string;
}

/**
 * pricing's one outbound dependency.
 *
 * POST /fx/quotes is the seam this service writes through: the ledger keeps
 * the quote in its own table (so a conversion can be re-derived years
 * later), applies the spread itself, and enforces the amount/party pins
 * when the quote is consumed. Quote creation is locked to the ledger.pricing
 * role — held by svc-pricing and nothing else — so no other caller can mint
 * a rate; a conversion is only as honest as the quote it consumes.
 */
@Injectable()
export class CoreLedgerClient {
  private readonly baseUrl: string;

  constructor(
    config: ConfigService,
    private readonly serviceTokens: ServiceTokenClient,
  ) {
    this.baseUrl = config.get<string>('CORE_LEDGER_URL', { infer: true })!;
  }

  /**
   * Mints a quote in the ledger. `rate` is the pre-spread mid, a decimal
   * string at 18 fixed decimals ("1 base = rate quote"); the ledger applies
   * spread_bps on top and pins the quote to fromAmount/partyId, so exactly
   * one conversion — this party's, for this amount — can consume it.
   */
  async createQuote(input: {
    baseCcy: string;
    quoteCcy: string;
    rate: string;
    spreadBps: number;
    source: string;
    ttlSeconds: number;
    fromAmount: string;
    partyId: string;
  }): Promise<LedgerQuote> {
    const res = await fetch(new URL('/fx/quotes', this.baseUrl), {
      method: 'POST',
      headers: {
        ...(await this.headers()),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        base_currency: input.baseCcy,
        quote_currency: input.quoteCcy,
        rate: input.rate,
        spread_bps: input.spreadBps,
        source: input.source,
        ttl_seconds: input.ttlSeconds,
        from_amount: input.fromAmount,
        party_id: input.partyId,
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`core-ledger POST /fx/quotes returned ${res.status}: ${detail.slice(0, 500)}`);
    }
    return (await res.json()) as LedgerQuote;
  }

  /** Reserves `amount` on the owner's wallet for an order. Idempotent on `key`. */
  createHold(input: { walletId: string; amount: string; reference: string; userId: string; key: string }): Promise<LedgerHold> {
    return this.userCall<LedgerHold>('POST', '/holds', input.userId, input.key, {
      wallet_id: input.walletId,
      amount: input.amount,
      purpose: 'ORDER',
      reference: input.reference,
    });
  }

  /** Releases everything left on the hold. Idempotent on `key`. */
  releaseHold(input: { holdId: string; userId: string; key: string }): Promise<LedgerHold> {
    return this.userCall<LedgerHold>('POST', `/holds/${encodeURIComponent(input.holdId)}/release`, input.userId, input.key, {});
  }

  /**
   * Converts straight out of a hold: `amount` must equal the hold's
   * remaining and the quote must be for exactly that amount. Returns the
   * ledger transaction. Idempotent on `key`.
   */
  convertFromHold(input: {
    holdId: string;
    fromWalletId: string;
    toWalletId: string;
    amount: string;
    quoteId: string;
    userId: string;
    key: string;
  }): Promise<{ id: string }> {
    return this.userCall<{ id: string }>('POST', '/fx/conversions', input.userId, input.key, {
      from_wallet_id: input.fromWalletId,
      to_wallet_id: input.toWalletId,
      amount: input.amount,
      quote_id: input.quoteId,
      hold_id: input.holdId,
    });
  }

  /** Reads a hold; used to tell whether a refused conversion had in fact captured it. */
  async getHold(input: { holdId: string; userId: string }): Promise<LedgerHold> {
    const res = await fetch(new URL(`/holds/${encodeURIComponent(input.holdId)}`, this.baseUrl), {
      headers: { ...(await this.headers()), 'X-User-Id': input.userId },
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new LedgerError(res.status, 'LEDGER_ERROR', `core-ledger GET /holds returned ${res.status}: ${detail.slice(0, 500)}`);
    }
    return (await res.json()) as LedgerHold;
  }

  /** A write made on behalf of `userId`: the ledger scopes holds to that owner. */
  private async userCall<T>(method: string, path: string, userId: string, key: string, body: unknown): Promise<T> {
    const res = await fetch(new URL(path, this.baseUrl), {
      method,
      headers: {
        ...(await this.headers()),
        'X-User-Id': userId,
        'Idempotency-Key': key,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      let code = 'LEDGER_ERROR';
      try {
        code = (JSON.parse(detail) as { code?: string }).code ?? code;
      } catch {
        // not an envelope (a proxy's 502 page): the status alone classifies it
      }
      throw new LedgerError(res.status, code, `core-ledger ${method} ${path} returned ${res.status}: ${detail.slice(0, 500)}`);
    }
    return (await res.json()) as T;
  }

  private async headers(): Promise<Record<string, string>> {
    // X-User-Id names pricing for the ledger's journal; the bearer is
    // pricing's own service-account token (H2: core-ledger authenticates
    // every call and svc-pricing holds ledger.pricing).
    return {
      'X-User-Id': 'pricing',
      Authorization: `Bearer ${await this.serviceTokens.accessToken()}`,
    };
  }
}
