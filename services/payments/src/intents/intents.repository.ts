import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DbService, Queryable } from '../db/db.service';

export type IntentDirection = 'DEPOSIT' | 'WITHDRAWAL' | 'TRANSFER';
export type IntentStatus = 'REQUIRES_ACTION' | 'PROCESSING' | 'CONVERTING' | 'SETTLED' | 'FAILED' | 'CANCELLED';

export interface PaymentIntent {
  id: string;
  partyId: string;
  direction: IntentDirection;
  amount: string;
  currency: string;
  walletId: string;
  bankAccountId: string | null;
  beneficiaryId: string | null;
  invoiceId: string | null;
  merchantId: string | null;
  billReference: string | null;
  rail: string;
  railRef: string;
  status: IntentStatus;
  ledgerTxId: string;
  idempotencyKey: string;
  description: string;
  failureReason: string;
  metadata: Record<string, unknown>;
  createdAt: Date;
  settledAt: Date | null;
  // --- Cross-asset source (004_cross_asset_intents.sql). All null/empty
  // unless the intent settles from a wallet the payer picked explicitly. ---
  sourceWalletId: string | null;
  sourceCurrency: string | null;
  quoteId: string | null;
  sourceAmount: string | null;
  conversionRef: string;
  /** The fee the ledger took on a settled withdrawal; null until one settles. */
  withdrawalFee: string | null;
  /** The fee charged to the merchant for this receipt ('0' once decided free); null until decided. */
  merchantFee: string | null;
  merchantFeeBps: number | null;
  /** Set when the ledger refused the fee; ends the retries. */
  merchantFeeFailedReason: string | null;
}

interface IntentRow {
  id: string;
  party_id: string;
  direction: IntentDirection;
  amount: string;
  currency: string;
  wallet_id: string;
  bank_account_id: string | null;
  beneficiary_id: string | null;
  invoice_id: string | null;
  merchant_id: string | null;
  bill_reference: string | null;
  rail: string;
  rail_ref: string;
  status: IntentStatus;
  ledger_tx_id: string;
  idempotency_key: string;
  description: string;
  failure_reason: string;
  metadata: Record<string, unknown>;
  created_at: Date;
  settled_at: Date | null;
  source_wallet_id: string | null;
  source_currency: string | null;
  quote_id: string | null;
  source_amount: string | null;
  conversion_ref: string;
  withdrawal_fee: string | null;
  merchant_fee: string | null;
  merchant_fee_bps: number | null;
  merchant_fee_failed_reason: string | null;
}

@Injectable()
export class IntentsRepository {
  constructor(private readonly db: DbService) {}

  /**
   * Creates an intent, or returns the existing one for this idempotency key.
   *
   * `ON CONFLICT DO UPDATE` on a no-op rather than `DO NOTHING`, because
   * `DO NOTHING` returns no row and the caller would then need a second query
   * — leaving a window where a concurrent request sees neither. Updating
   * `updated_at` is the cheapest way to make the conflict path still RETURN.
   *
   * `q` lets the service write the intent and its audit event together.
   */
  async create(
    input: {
      partyId: string;
      direction: IntentDirection;
      amount: string;
      currency: string;
      walletId: string;
      bankAccountId?: string | null;
      beneficiaryId?: string | null;
      invoiceId?: string | null;
      merchantId?: string | null;
      billReference?: string | null;
      rail: string;
      idempotencyKey: string;
      description?: string;
      metadata?: Record<string, unknown>;
      status?: IntentStatus;
      sourceWalletId?: string | null;
      sourceCurrency?: string | null;
      quoteId?: string | null;
      sourceAmount?: string | null;
      conversionRef?: string;
    },
    q: Queryable = this.db,
  ): Promise<{ intent: PaymentIntent; created: boolean }> {
    const { rows } = await q.query<IntentRow & { inserted: boolean }>(
      `INSERT INTO payment_intents
         (id, party_id, direction, amount, currency, wallet_id, bank_account_id,
          beneficiary_id, invoice_id, rail, idempotency_key, description, metadata,
          status, source_wallet_id, source_currency, quote_id, source_amount, conversion_ref,
          merchant_id, bill_reference)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
       ON CONFLICT (idempotency_key) DO UPDATE SET updated_at = payment_intents.updated_at
       RETURNING *, (xmax = 0) AS inserted`,
      [
        `pi_${randomUUID()}`,
        input.partyId,
        input.direction,
        input.amount,
        input.currency,
        input.walletId,
        input.bankAccountId ?? null,
        input.beneficiaryId ?? null,
        input.invoiceId ?? null,
        input.rail,
        input.idempotencyKey,
        input.description ?? '',
        input.metadata ?? {},
        input.status ?? 'REQUIRES_ACTION',
        input.sourceWalletId ?? null,
        input.sourceCurrency ?? null,
        input.quoteId ?? null,
        input.sourceAmount ?? null,
        input.conversionRef ?? '',
        input.merchantId ?? null,
        input.billReference ?? null,
      ],
    );
    return { intent: toIntent(rows[0]), created: rows[0].inserted };
  }

  async find(id: string): Promise<PaymentIntent | null> {
    const { rows } = await this.db.query<IntentRow>('SELECT * FROM payment_intents WHERE id = $1', [id]);
    return rows[0] ? toIntent(rows[0]) : null;
  }

  async findByRailRef(rail: string, railRef: string): Promise<PaymentIntent | null> {
    const { rows } = await this.db.query<IntentRow>(
      'SELECT * FROM payment_intents WHERE rail = $1 AND rail_ref = $2 ORDER BY created_at DESC LIMIT 1',
      [rail, railRef],
    );
    return rows[0] ? toIntent(rows[0]) : null;
  }

  async listForParty(partyId: string, limit = 50): Promise<PaymentIntent[]> {
    const { rows } = await this.db.query<IntentRow>(
      'SELECT * FROM payment_intents WHERE party_id = $1 ORDER BY created_at DESC LIMIT $2',
      [partyId, limit],
    );
    return rows.map(toIntent);
  }

  async listMerchantPayments(partyId: string, limit = 100): Promise<PaymentIntent[]> {
    const { rows } = await this.db.query<IntentRow>(
      'SELECT * FROM payment_intents WHERE party_id = $1 AND merchant_id IS NOT NULL ORDER BY created_at DESC LIMIT $2',
      [partyId, limit],
    );
    return rows.map(toIntent);
  }

  /**
   * What the merchants owned by `partyId` have received: settled payments into
   * their wallets, newest first. A RAIL biller is not a receipt (nothing
   * lands in a wallet), so only WALLET merchants appear.
   */
  async listReceived(partyId: string, limit = 100): Promise<PaymentIntent[]> {
    const { rows } = await this.db.query<IntentRow>(
      `SELECT i.* FROM payment_intents i JOIN merchants m ON m.id = i.merchant_id
        WHERE m.party_id = $1 AND m.settlement_kind = 'WALLET' AND i.status = 'SETTLED'
        ORDER BY i.settled_at DESC LIMIT $2`,
      [partyId, limit],
    );
    return rows.map(toIntent);
  }

  /** All-time gross and fee per currency over the same receipts, for the merchant's statement total. */
  async receivedTotals(partyId: string): Promise<Array<{ currency: string; gross: string; fee: string }>> {
    const { rows } = await this.db.query<{ currency: string; gross: string; fee: string }>(
      `SELECT i.currency, SUM(i.amount::numeric)::text AS gross, SUM(COALESCE(i.merchant_fee, '0')::numeric)::text AS fee
         FROM payment_intents i JOIN merchants m ON m.id = i.merchant_id
        WHERE m.party_id = $1 AND m.settlement_kind = 'WALLET' AND i.status = 'SETTLED'
        GROUP BY i.currency ORDER BY i.currency`,
      [partyId],
    );
    return rows;
  }

  /** The settled receipts of these intents, for the till's charge list. */
  async findSettled(ids: string[]): Promise<PaymentIntent[]> {
    const { rows } = await this.db.query<IntentRow>(`SELECT * FROM payment_intents WHERE id = ANY($1) AND status = 'SETTLED'`, [ids]);
    return rows.map(toIntent);
  }

  // --- The merchant fee's work queue ---------------------------------------

  /**
   * Settled receipts into a merchant's wallet whose fee has not been decided
   * (the migration backfills older ones, so these are all new), oldest first.
   */
  async feePending(limit: number): Promise<string[]> {
    const { rows } = await this.db.query<{ id: string }>(
      `SELECT id FROM payment_intents
        WHERE merchant_id IS NOT NULL AND status = 'SETTLED' AND direction = 'TRANSFER'
          AND metadata ? 'payeeWalletId' AND merchant_fee IS NULL AND merchant_fee_failed_reason IS NULL
        ORDER BY settled_at LIMIT $1`,
      [limit],
    );
    return rows.map((r) => r.id);
  }

  /** Locks one pending receipt for the transaction; null when another poller has it or it has been decided. */
  async lockFeePending(q: Queryable, id: string): Promise<PaymentIntent | null> {
    const { rows } = await q.query<IntentRow>(
      `SELECT * FROM payment_intents WHERE id = $1 AND merchant_fee IS NULL AND merchant_fee_failed_reason IS NULL FOR UPDATE SKIP LOCKED`,
      [id],
    );
    return rows[0] ? toIntent(rows[0]) : null;
  }

  async recordMerchantFee(q: Queryable, id: string, fee: string, bps: number): Promise<void> {
    await q.query('UPDATE payment_intents SET merchant_fee = $2, merchant_fee_bps = $3 WHERE id = $1', [id, fee, bps]);
  }

  async recordMerchantFeeFailure(q: Queryable, id: string, reason: string): Promise<void> {
    await q.query('UPDATE payment_intents SET merchant_fee_failed_reason = $2 WHERE id = $1', [id, reason.slice(0, 2000)]);
  }

  async recordRailAccepted(id: string, railRef: string, status: IntentStatus, q: Queryable = this.db): Promise<void> {
    await q.query(
      `UPDATE payment_intents SET rail_ref = $2, status = $3, updated_at = now() WHERE id = $1`,
      [id, railRef, status],
    );
  }

  /**
   * Marks an intent settled, but only if it wasn't already.
   *
   * The `ledger_tx_id = ''` predicate is the idempotency guard for the whole
   * settlement path: a duplicate rail callback (which every real rail sends,
   * and the outbox pattern guarantees) updates zero rows and the caller knows
   * not to post a second journal transaction. Checking in application code
   * instead would leave a window between the read and the write that two
   * concurrent callbacks fit through.
   *
   * `q` lets settlement run this inside the transaction that also writes the
   * outbox event, so the intent cannot say SETTLED without the event existing.
   */
  async markSettled(id: string, ledgerTxId: string, q: Queryable = this.db): Promise<boolean> {
    const { rows } = await q.query<{ id: string }>(
      `UPDATE payment_intents
          SET status = 'SETTLED', ledger_tx_id = $2, settled_at = now(),
              failure_reason = '', updated_at = now()
        WHERE id = $1 AND ledger_tx_id = ''
        RETURNING id`,
      [id, ledgerTxId],
    );
    return rows.length > 0;
  }

  /** Records the fee a withdrawal's ledger posting took, for the withdrawal promise's refund. */
  async recordWithdrawalFee(id: string, fee: string, q: Queryable = this.db): Promise<void> {
    await q.query('UPDATE payment_intents SET withdrawal_fee = $2 WHERE id = $1', [id, fee]);
  }

  /**
   * Marks an intent failed. Returns whether this call made the transition.
   *
   * Never overwrites a settled intent: a late failure callback for money that
   * already landed must not un-settle it in this database while the journal
   * still says it moved. Nor does it re-fail a FAILED one — a rail repeating
   * its failure callback is routine, and only the first should produce a
   * payment.failed event (the first reason is the one kept).
   */
  async markFailed(id: string, reason: string, q: Queryable = this.db): Promise<boolean> {
    const { rows } = await q.query<{ id: string }>(
      `UPDATE payment_intents
          SET status = 'FAILED', failure_reason = $2, updated_at = now()
        WHERE id = $1 AND status NOT IN ('SETTLED', 'CANCELLED', 'FAILED')
        RETURNING id`,
      [id, reason.slice(0, 2000)],
    );
    return rows.length > 0;
  }

  async markCancelled(id: string, partyId: string, q: Queryable = this.db): Promise<boolean> {
    const { rows } = await q.query<{ id: string }>(
      `UPDATE payment_intents SET status = 'CANCELLED', updated_at = now()
        WHERE id = $1 AND party_id = $2 AND status = 'REQUIRES_ACTION'
        RETURNING id`,
      [id, partyId],
    );
    return rows.length > 0;
  }

  /**
   * Records the redemption saga's correlation id, once. The empty-guard makes
   * the write idempotent: the create flow and the poller's recovery both post
   * the same redemption (same idempotency key), and whoever stores the id
   * first wins.
   */
  async setConversionRef(id: string, conversionRef: string): Promise<boolean> {
    const { rows } = await this.db.query<{ id: string }>(
      `UPDATE payment_intents SET conversion_ref = $2, updated_at = now()
        WHERE id = $1 AND conversion_ref = ''
        RETURNING id`,
      [id, conversionRef],
    );
    return rows.length > 0;
  }

  /**
   * Claims CONVERTING intents whose poll lease is due — the conversion
   * poller's work queue. `FOR UPDATE SKIP LOCKED` with a bumped
   * `conversion_next_poll_at` is the outbox claim's shape, for the same
   * reason: every payments replica can run a poller without blocking on, or
   * double-working, another's rows, and a poller that dies mid-intent leaves
   * its rows due again once the lease runs out.
   */
  async claimConverting(limit: number, leaseSeconds: number): Promise<PaymentIntent[]> {
    const { rows } = await this.db.query<IntentRow>(
      `UPDATE payment_intents
          SET conversion_next_poll_at = now() + make_interval(secs => $2)
        WHERE id IN (
              SELECT id FROM payment_intents
               WHERE status = 'CONVERTING' AND conversion_next_poll_at <= now()
               ORDER BY conversion_next_poll_at
               FOR UPDATE SKIP LOCKED
               LIMIT $1)
      RETURNING *`,
      [limit, leaseSeconds],
    );
    return rows.map(toIntent);
  }
}

function toIntent(row: IntentRow): PaymentIntent {
  return {
    id: row.id,
    partyId: row.party_id,
    direction: row.direction,
    amount: row.amount,
    currency: row.currency,
    walletId: row.wallet_id,
    bankAccountId: row.bank_account_id,
    beneficiaryId: row.beneficiary_id,
    invoiceId: row.invoice_id,
    merchantId: row.merchant_id ?? null,
    billReference: row.bill_reference ?? null,
    rail: row.rail,
    railRef: row.rail_ref,
    status: row.status,
    ledgerTxId: row.ledger_tx_id,
    idempotencyKey: row.idempotency_key,
    description: row.description,
    failureReason: row.failure_reason,
    metadata: row.metadata ?? {},
    createdAt: row.created_at,
    settledAt: row.settled_at,
    sourceWalletId: row.source_wallet_id ?? null,
    sourceCurrency: row.source_currency ?? null,
    quoteId: row.quote_id ?? null,
    sourceAmount: row.source_amount ?? null,
    conversionRef: row.conversion_ref ?? '',
    withdrawalFee: row.withdrawal_fee ?? null,
    merchantFee: row.merchant_fee ?? null,
    merchantFeeBps: row.merchant_fee_bps ?? null,
    merchantFeeFailedReason: row.merchant_fee_failed_reason ?? null,
  };
}
