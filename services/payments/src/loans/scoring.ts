export interface ScoreInputs {
  /** The party's KYC tier rank (0 = unverified). */
  kycRank: number;
  kycTier: string;
  accountAgeDays: number;
  /** Settled deposits in the last 90 days. */
  inflowCount90: number;
  /** Installments paid on or before their due date / paid or still unpaid after it. */
  onTime: number;
  late: number;
  defaults: number;
}

export interface ScoreFactor {
  name: string;
  impact: number;
  detail: string;
}

export interface CreditScore {
  score: number;
  factors: ScoreFactor[];
}

const BASE = 520;

/**
 * An explainable score on the 300-850 scale: a base of 520 plus one signed
 * contribution per factor, each shown to the customer as it was counted.
 * shortcut: inflow volume is not scored, only count, because amounts span
 * currencies with no common unit; add an FX-normalised amount when pricing
 * has a base rate.
 */
export function scoreOf(i: ScoreInputs): CreditScore {
  const months = Math.floor(i.accountAgeDays / 30);
  const factors: ScoreFactor[] = [
    {
      name: 'Identity verification',
      impact: i.kycRank <= 0 ? -40 : Math.min(i.kycRank, 3) * 40,
      detail: i.kycRank <= 0 ? 'Identity not yet verified' : `Verified to ${i.kycTier}`,
    },
    { name: 'Account age', impact: Math.min(months, 12) * 5, detail: `${months} month${months === 1 ? '' : 's'} on the platform` },
    {
      name: 'Recent inflows',
      impact: Math.min(i.inflowCount90, 12) * 8,
      detail: `${i.inflowCount90} deposit${i.inflowCount90 === 1 ? '' : 's'} in the last 90 days`,
    },
    {
      name: 'Repayment history',
      impact: Math.min(i.onTime, 5) * 20 - Math.min(i.late * 30, 90) - i.defaults * 150,
      detail: `${i.onTime} on time, ${i.late} late, ${i.defaults} default${i.defaults === 1 ? '' : 's'}`,
    },
  ];
  const raw = BASE + factors.reduce((sum, f) => sum + f.impact, 0);
  return { score: Math.max(300, Math.min(850, raw)), factors };
}
