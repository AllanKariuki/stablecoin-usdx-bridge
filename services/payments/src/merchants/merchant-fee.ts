import { ConfigService } from '@nestjs/config';
import { decimalsFor, fromScaled, Money, toMoney, toScaled } from '../money/money';

/**
 * The merchant fee (founder/pricing.md v2): customers pay nothing to pay;
 * a merchant pays a little under what Lipa na M-Pesa Buy Goods charges (free
 * up to KES 500, 0.55%, capped at KES 200 since 7 Aug 2026).
 */
export type FeeTier = 'STARTER' | 'BUSINESS' | 'FOUNDING';
export const FEE_TIERS: FeeTier[] = ['STARTER', 'BUSINESS', 'FOUNDING'];

export interface MerchantFeeConfig {
  starterBps: number;
  businessBps: number;
  /** KES, decimal string: a receipt at or under this (at the reference rate) is free. */
  freeUnderKes: string;
  /** KES, decimal string: the most one receipt can be charged (at the reference rate). */
  capKes: string;
  foundingMax: number;
}

export type FeeReason = 'FOUNDING' | 'FREE_BAND' | 'CAPPED' | 'STANDARD' | 'RATE_UNAVAILABLE';

export function merchantFeeConfig(config: ConfigService): MerchantFeeConfig {
  const get = (key: string) => config.get<string | number>(key);
  return {
    starterBps: Number(get('MERCHANT_FEE_STARTER_BPS') ?? 50),
    businessBps: Number(get('MERCHANT_FEE_BUSINESS_BPS') ?? 40),
    freeUnderKes: String(get('MERCHANT_FEE_FREE_UNDER_KES') ?? '500'),
    capKes: String(get('MERCHANT_FEE_CAP_KES') ?? '200'),
    foundingMax: Number(get('MERCHANT_FOUNDING_MAX') ?? 50),
  };
}

/** The rate a tier pays right now: FOUNDING is free until its date, then it is STARTER. */
export function tierBps(tier: FeeTier, foundingUntil: Date | null, now: Date, config: MerchantFeeConfig): number {
  if (tier === 'BUSINESS') return config.businessBps;
  if (tier === 'FOUNDING' && foundingUntil && now < foundingUntil) return 0;
  return config.starterBps;
}

/**
 * The fee on one receipt, in the currency received.
 *
 * `kesRate` is how many KES one unit of `currency` is worth at pricing's
 * reference rate (null for KES itself, which needs none, and for a currency
 * whose rate could not be read). The KES thresholds are compared and capped
 * in the received currency with exact BigInt arithmetic, and the fee is
 * rounded DOWN at the currency's decimals: a merchant is never charged a
 * fraction of a unit more than the rate says.
 *
 * Without a rate for a non-KES receipt the fee is 0 (reason RATE_UNAVAILABLE)
 * rather than a guess; the caller logs it.
 */
export function merchantFee(input: {
  amount: string;
  currency: string;
  tier: FeeTier;
  foundingUntil: Date | null;
  now: Date;
  kesRate: string | null;
  config: MerchantFeeConfig;
}): { fee: string; bps: number; reason: FeeReason } {
  const { amount, currency, config } = input;
  const decimals = decimalsFor(currency);
  const zero = fromScaled(0n, decimals);

  const bps = tierBps(input.tier, input.foundingUntil, input.now, config);
  if (bps === 0) return { fee: zero, bps, reason: 'FOUNDING' };

  const rate = currency === 'KES' ? 10n ** 18n : toScaled(input.kesRate ?? '', 18);
  if (rate <= 0n) return { fee: zero, bps, reason: 'RATE_UNAVAILABLE' };

  // amount * rate is the KES value scaled by 10^(decimals + 18); a KES
  // threshold with 2 decimals lifts to the same scale by 10^(decimals + 16).
  const scaled = toScaled(amount, decimals);
  const kesScale = 10n ** BigInt(decimals + 16);
  if (scaled * rate <= toScaled(config.freeUnderKes, 2) * kesScale) return { fee: zero, bps, reason: 'FREE_BAND' };

  const fee = (scaled * BigInt(bps)) / 10_000n;
  const cap = (toScaled(config.capKes, 2) * kesScale) / rate;
  return fee > cap ? { fee: fromScaled(cap, decimals), bps, reason: 'CAPPED' } : { fee: fromScaled(fee, decimals), bps, reason: 'STANDARD' };
}

/**
 * A receipt as the merchant sees it: gross (what the payer paid), the fee
 * (null while undecided or refused; feeFailed says which) and net (what the
 * merchant keeps).
 */
export function receiptOf(i: { amount: string; currency: string; merchantFee: string | null; merchantFeeBps: number | null; merchantFeeFailedReason: string | null }): {
  gross: Money;
  fee: Money | null;
  feeBps: number | null;
  feeFailed: boolean;
  net: Money;
} {
  const decimals = decimalsFor(i.currency);
  const net = i.merchantFee === null ? i.amount : fromScaled(toScaled(i.amount, decimals) - toScaled(i.merchantFee, decimals), decimals);
  return {
    gross: toMoney(i.amount, i.currency),
    fee: i.merchantFee === null ? null : toMoney(i.merchantFee, i.currency),
    feeBps: i.merchantFeeBps,
    feeFailed: i.merchantFeeFailedReason !== null,
    net: toMoney(net, i.currency),
  };
}
