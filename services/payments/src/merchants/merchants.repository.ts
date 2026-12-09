import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DbService, Queryable } from '../db/db.service';
import { FeeTier } from './merchant-fee';

export const CATEGORIES = ['UTILITIES', 'AIRTIME', 'INTERNET_TV', 'STREAMING', 'SHOPPING', 'EDUCATION', 'GOVERNMENT', 'OTHER'] as const;
export type MerchantCategory = (typeof CATEGORIES)[number];
export type MerchantStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';

/** A currency a merchant takes and the wallet it settles into (null for a RAIL biller, which has no wallet). */
export interface AcceptedCurrency {
  currency: string;
  settlementWalletId: string | null;
}

export interface Merchant {
  id: string;
  partyId: string | null;
  name: string;
  category: MerchantCategory;
  description: string;
  currency: string;
  settlementKind: 'WALLET' | 'RAIL';
  settlementWalletId: string | null;
  /** WALLET merchants: the accepted-currency rows. RAIL billers: just their one currency. */
  acceptedCurrencies: AcceptedCurrency[];
  bankId: string | null;
  accountRef: string | null;
  referenceLabel: string;
  referencePattern: string;
  status: MerchantStatus;
  reviewNote: string;
  feeTier: FeeTier;
  /** FOUNDING's free period ends here; null for any other tier. */
  foundingUntil: Date | null;
  createdAt: Date;
}

export interface SavedMerchant {
  id: string;
  merchantId: string;
  billReference: string;
  nickname: string;
  createdAt: Date;
}

type Row = Record<string, any>;

// Every read carries the accepted currencies, so no caller can see a WALLET
// merchant without them and mistake it for single-currency.
const SELECT_MERCHANT = `SELECT m.*,
  COALESCE((SELECT json_agg(json_build_object('currency', a.currency, 'settlementWalletId', a.settlement_wallet_id) ORDER BY a.currency)
              FROM merchant_accepted_currencies a WHERE a.merchant_id = m.id), '[]'::json) AS accepted
  FROM merchants m`;

@Injectable()
export class MerchantsRepository {
  constructor(private readonly db: DbService) {}

  async find(id: string, q: Queryable = this.db): Promise<Merchant | null> {
    const { rows } = await q.query<Row>(`${SELECT_MERCHANT} WHERE m.id = $1`, [id]);
    return rows[0] ? toMerchant(rows[0]) : null;
  }

  /** The payable merchant, or null: only APPROVED merchants can be paid or browsed. */
  async findApproved(id: string): Promise<Merchant | null> {
    const m = await this.find(id);
    return m?.status === 'APPROVED' ? m : null;
  }

  async listApproved(category?: string, search?: string): Promise<Merchant[]> {
    const { rows } = await this.db.query<Row>(
      `${SELECT_MERCHANT}
        WHERE m.status = 'APPROVED'
          AND ($1::text IS NULL OR m.category = $1)
          AND ($2::text IS NULL OR m.name ILIKE '%' || $2 || '%')
        ORDER BY m.name`,
      [category ?? null, search ?? null],
    );
    return rows.map(toMerchant);
  }

  async listForParty(partyId: string): Promise<Merchant[]> {
    const { rows } = await this.db.query<Row>(`${SELECT_MERCHANT} WHERE m.party_id = $1 ORDER BY m.created_at DESC`, [partyId]);
    return rows.map(toMerchant);
  }

  async listByStatus(status: MerchantStatus): Promise<Merchant[]> {
    const { rows } = await this.db.query<Row>(`${SELECT_MERCHANT} WHERE m.status = $1 ORDER BY m.created_at`, [status]);
    return rows.map(toMerchant);
  }

  async apply(
    input: {
      partyId: string;
      name: string;
      category: MerchantCategory;
      description: string;
      currency: string;
      settlementWalletId: string;
      referenceLabel?: string;
      referencePattern?: string;
    },
    q: Queryable = this.db,
  ): Promise<Merchant> {
    const id = `mer_${randomUUID()}`;
    await q.query(
      `INSERT INTO merchants (id, party_id, name, category, description, currency, settlement_kind,
                              settlement_wallet_id, reference_label, reference_pattern, status)
       VALUES ($1,$2,$3,$4,$5,$6,'WALLET',$7, COALESCE($8, 'Account number'), COALESCE($9, '^.{1,64}$'), 'PENDING')`,
      [
        id,
        input.partyId,
        input.name,
        input.category,
        input.description,
        input.currency,
        input.settlementWalletId,
        input.referenceLabel ?? null,
        input.referencePattern ?? null,
      ],
    );
    // The primary currency is an accepted currency like any other: payment
    // code reads only the accepted rows.
    await this.setAccepted(id, input.currency, input.settlementWalletId, q);
    return (await this.find(id, q))!;
  }

  /** Accepts `currency` into `walletId`, replacing the wallet when the currency is already accepted. */
  async setAccepted(merchantId: string, currency: string, walletId: string, q: Queryable = this.db): Promise<void> {
    await q.query(
      `INSERT INTO merchant_accepted_currencies (merchant_id, currency, settlement_wallet_id) VALUES ($1,$2,$3)
       ON CONFLICT (merchant_id, currency) DO UPDATE SET settlement_wallet_id = EXCLUDED.settlement_wallet_id`,
      [merchantId, currency, walletId],
    );
  }

  /** Moves a merchant to `to` from one of `from`; null when it is in neither. */
  async review(id: string, from: MerchantStatus[], to: MerchantStatus, note: string, q: Queryable): Promise<Merchant | null> {
    const { rows } = await q.query<Row>(
      `UPDATE merchants SET status = $3, review_note = $4, updated_at = now()
        WHERE id = $1 AND status = ANY($2) RETURNING id`,
      [id, from, to, note],
    );
    return rows[0] ? this.find(id, q) : null;
  }

  /**
   * Sets a merchant's fee tier. FOUNDING starts a free period of
   * `foundingMonths` (kept as is if the merchant is already FOUNDING, so
   * re-saving cannot extend it); any other tier clears it. Null when there is
   * no such merchant.
   */
  async setTier(id: string, tier: FeeTier, foundingMonths: number, q: Queryable): Promise<Merchant | null> {
    const { rows } = await q.query<Row>(
      `UPDATE merchants
          SET founding_until = CASE WHEN $2 <> 'FOUNDING' THEN NULL
                                    WHEN fee_tier = 'FOUNDING' THEN founding_until
                                    ELSE now() + make_interval(months => $3) END,
              fee_tier = $2, updated_at = now()
        WHERE id = $1 AND settlement_kind = 'WALLET' RETURNING id`,
      [id, tier, foundingMonths],
    );
    return rows[0] ? this.find(id, q) : null;
  }

  /** The founding places taken: every merchant flagged FOUNDING, expired or not, until staff move it. */
  async foundingCount(q: Queryable = this.db): Promise<number> {
    const { rows } = await q.query<{ n: string }>(`SELECT count(*) AS n FROM merchants WHERE fee_tier = 'FOUNDING'`);
    return Number(rows[0].n);
  }

  // --- Saved merchants ----------------------------------------------------

  async savedFor(partyId: string): Promise<SavedMerchant[]> {
    const { rows } = await this.db.query<Row>(
      `SELECT s.* FROM saved_merchants s JOIN merchants m ON m.id = s.merchant_id
        WHERE s.party_id = $1 AND m.status = 'APPROVED' ORDER BY s.created_at DESC`,
      [partyId],
    );
    return rows.map(toSaved);
  }

  async save(partyId: string, merchantId: string, billReference: string, nickname: string): Promise<SavedMerchant> {
    const { rows } = await this.db.query<Row>(
      `INSERT INTO saved_merchants (id, party_id, merchant_id, bill_reference, nickname)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (party_id, merchant_id, bill_reference) DO UPDATE SET nickname = EXCLUDED.nickname
       RETURNING *`,
      [`sm_${randomUUID()}`, partyId, merchantId, billReference, nickname],
    );
    return toSaved(rows[0]);
  }

  async unsave(partyId: string, id: string): Promise<boolean> {
    const { rows } = await this.db.query<{ id: string }>(
      'DELETE FROM saved_merchants WHERE id = $1 AND party_id = $2 RETURNING id',
      [id, partyId],
    );
    return rows.length > 0;
  }

  async namesFor(ids: string[]): Promise<Map<string, string>> {
    const { rows } = await this.db.query<{ id: string; name: string }>('SELECT id, name FROM merchants WHERE id = ANY($1)', [ids]);
    return new Map(rows.map((r) => [r.id, r.name]));
  }
}

/** Whether `reference` satisfies the merchant's pattern. Patterns are vetted on apply, so a bad one never matches. */
export function referenceMatches(merchant: Pick<Merchant, 'referencePattern'>, reference: string): boolean {
  try {
    return new RegExp(merchant.referencePattern).test(reference);
  } catch {
    return false;
  }
}

function toMerchant(row: Row): Merchant {
  return {
    id: row.id,
    partyId: row.party_id,
    name: row.name,
    category: row.category,
    description: row.description,
    currency: row.currency,
    settlementKind: row.settlement_kind,
    settlementWalletId: row.settlement_wallet_id,
    acceptedCurrencies:
      row.settlement_kind === 'WALLET' ? row.accepted : [{ currency: row.currency, settlementWalletId: null }],
    bankId: row.bank_id,
    accountRef: row.account_ref,
    referenceLabel: row.reference_label,
    referencePattern: row.reference_pattern,
    status: row.status,
    reviewNote: row.review_note,
    feeTier: row.fee_tier,
    foundingUntil: row.founding_until ?? null,
    createdAt: row.created_at,
  };
}

function toSaved(row: Row): SavedMerchant {
  return {
    id: row.id,
    merchantId: row.merchant_id,
    billReference: row.bill_reference,
    nickname: row.nickname,
    createdAt: row.created_at,
  };
}
