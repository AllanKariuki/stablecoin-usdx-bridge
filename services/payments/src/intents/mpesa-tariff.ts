import { HttpStatus } from '@nestjs/common';
import { PlatformException } from '@damp/nest-platform';
import { fromScaled, toScaled } from '../money/money';

/** One band of Safaricom's published tariff: amounts up to and including `max` (KES) cost `fee`. */
export interface TariffBand {
  max: string;
  fee: string;
}

const KES_DECIMALS = 2;

/**
 * Reads an MPESA_TARIFF_* env value. Empty is no tariff (no charge). Anything
 * malformed throws, so a typo fails the boot rather than charging a customer
 * the wrong fee.
 */
export function parseTariff(name: string, raw: string): TariffBand[] {
  if (!raw.trim()) return [];
  const bands: unknown = JSON.parse(raw);
  if (!Array.isArray(bands) || bands.length === 0) throw new Error(`${name} must be a non-empty JSON array of {max, fee}`);
  let previous = 0n;
  return bands.map((band: Partial<TariffBand>) => {
    if (typeof band?.max !== 'string' || typeof band.fee !== 'string') {
      throw new Error(`${name} bands need string "max" and "fee" amounts`);
    }
    const max = toScaled(band.max, KES_DECIMALS);
    toScaled(band.fee, KES_DECIMALS);
    if (max <= previous) throw new Error(`${name} band maxima must be positive and strictly ascending`);
    previous = max;
    return { max: band.max, fee: band.fee };
  });
}

/**
 * The tariff fee for `amount` (KES): the fee of the first band whose inclusive
 * upper bound covers it. No bands means no tariff configured, so no charge. An
 * amount above the last band has no published fee, and guessing one would
 * charge a customer money nobody can account for.
 */
export function mpesaCharge(bands: TariffBand[], amount: string): string {
  if (bands.length === 0) return '0.00';
  const scaled = toScaled(amount, KES_DECIMALS);
  const band = bands.find((b) => scaled <= toScaled(b.max, KES_DECIMALS));
  if (!band) {
    throw new PlatformException(
      HttpStatus.UNPROCESSABLE_ENTITY,
      'MPESA_AMOUNT_ABOVE_TARIFF',
      `KES ${amount} is above the highest M-Pesa tariff band`,
    );
  }
  return fromScaled(toScaled(band.fee, KES_DECIMALS), KES_DECIMALS);
}
