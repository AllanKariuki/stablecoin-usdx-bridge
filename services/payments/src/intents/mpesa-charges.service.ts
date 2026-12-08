import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DbService } from '../db/db.service';
import { toScaled } from '../money/money';
import { mpesaCharge, parseTariff, TariffBand } from './mpesa-tariff';
import { PaymentIntent } from './intents.repository';

const FIRST_WITHDRAWAL = 'FIRST_WITHDRAWAL';
const FIRST_TOPUP = 'FIRST_TOPUP';

/**
 * What M-Pesa costs the customer, passed through at cost, and the first-round-
 * trip launch promotion that waives it once. Tariffs come from config (the
 * real values are Safaricom's published ones); with none configured every
 * charge is nothing.
 */
@Injectable()
export class MpesaCharges {
  private readonly b2c: TariffBand[];
  private readonly c2b: TariffBand[];
  private readonly promoUntil: number | null;
  private readonly promoMax: bigint;

  constructor(
    private readonly db: DbService,
    config: ConfigService,
  ) {
    this.b2c = parseTariff('MPESA_TARIFF_B2C', config.get<string>('MPESA_TARIFF_B2C') ?? '');
    this.c2b = parseTariff('MPESA_TARIFF_C2B', config.get<string>('MPESA_TARIFF_C2B') ?? '');
    const until = config.get<string>('PROMO_FIRST_ROUND_TRIP_UNTIL') ?? '';
    this.promoUntil = until ? new Date(until).getTime() : null;
    if (Number.isNaN(this.promoUntil)) throw new Error('PROMO_FIRST_ROUND_TRIP_UNTIL must be an ISO date');
    this.promoMax = toScaled(config.get<string>('PROMO_FIRST_ROUND_TRIP_MAX_KES') ?? '100', 2);
  }

  /** True when the tariff carries a B2C fee, so withdrawals post an explicit fee. */
  get chargesWithdrawals(): boolean {
    return this.b2c.length > 0;
  }

  /** The fee a top-up or withdrawal of `amount` would show right now; read-only, claims nothing. */
  async preview(direction: 'deposit' | 'withdrawal', amount: string, partyId: string): Promise<{ fee: string; waived: boolean }> {
    if (direction === 'deposit') return { fee: mpesaCharge(this.c2b, amount), waived: false };
    const fee = mpesaCharge(this.b2c, amount);
    const waived = toScaled(fee, 2) > 0n && this.eligible(amount) && !(await this.redeemed(partyId, FIRST_WITHDRAWAL));
    return { fee: waived ? '0.00' : fee, waived };
  }

  /**
   * The B2C fee to post with this withdrawal, or null when no tariff is
   * configured (the ledger's own fee applies). The waiver is claimed here, at
   * settlement, so a party's first withdrawal can only be waived once.
   */
  async withdrawalFee(intent: PaymentIntent): Promise<string | null> {
    if (!this.chargesWithdrawals) return null;
    const fee = mpesaCharge(this.b2c, intent.amount);
    if (toScaled(fee, 2) > 0n && this.eligible(intent.amount) && (await this.claim(intent, FIRST_WITHDRAWAL))) return '0.00';
    return fee;
  }

  /** The C2B fee to credit back for this first top-up, or null when none is owed. */
  async topupCredit(intent: PaymentIntent): Promise<string | null> {
    if (this.c2b.length === 0 || !this.eligible(intent.amount)) return null;
    const fee = mpesaCharge(this.c2b, intent.amount);
    if (toScaled(fee, 2) === 0n) return null;
    return (await this.claim(intent, FIRST_TOPUP)) ? fee : null;
  }

  private eligible(amount: string): boolean {
    return this.promoUntil !== null && Date.now() < this.promoUntil && toScaled(amount, 2) <= this.promoMax;
  }

  private async redeemed(partyId: string, promo: string): Promise<boolean> {
    const { rows } = await this.db.query('SELECT 1 FROM promo_redemptions WHERE party_id = $1 AND promo = $2', [partyId, promo]);
    return rows.length > 0;
  }

  /** True for the one intent that holds this party's redemption; a retry of that intent still gets it. */
  private async claim(intent: PaymentIntent, promo: string): Promise<boolean> {
    const { rows } = await this.db.query<{ intent_id: string }>(
      `INSERT INTO promo_redemptions (party_id, promo, intent_id) VALUES ($1, $2, $3)
       ON CONFLICT (party_id, promo) DO UPDATE SET intent_id = promo_redemptions.intent_id
       RETURNING intent_id`,
      [intent.partyId, promo, intent.id],
    );
    return rows[0].intent_id === intent.id;
  }
}
