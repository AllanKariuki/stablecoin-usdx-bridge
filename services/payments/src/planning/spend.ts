import { Queryable } from '../db/db.service';
import { PaymentIntent } from '../intents/intents.repository';
import { decimalsFor, fromScaled, toScaled } from '../money/money';
import { OutboxRepository } from '../outbox/outbox.repository';
import { Category, categoryOf } from './categories';

/** Alerts fire when a month's spend first reaches each of these percentages of the limit. */
export const THRESHOLDS = [80, 100];

/**
 * A settled outflow with its effective category. Spending is the party's
 * settled TRANSFER and WITHDRAWAL intents as payer; conversions are not
 * spending. `currency` and `amount` are the payee-side intent figures: a
 * cross-currency payment counts in the currency the payee received, not the
 * currency of the wallet it was funded from.
 */
export interface Outflow {
  intentId: string;
  category: Category;
  amount: string;
  currency: string;
  counterparty: string;
  settledAt: Date;
}

/** [start, end) of a YYYY-MM month in UTC; the current month when omitted. */
export function monthRange(month?: string): { month: string; from: Date; to: Date } {
  const now = new Date();
  const [y, m] = month ? month.split('-').map(Number) : [now.getUTCFullYear(), now.getUTCMonth() + 1];
  const from = new Date(Date.UTC(y, m - 1, 1));
  return { month: `${y}-${String(m).padStart(2, '0')}`, from, to: new Date(Date.UTC(y, m, 1)) };
}

export async function listOutflows(q: Queryable, partyId: string, from: Date, to: Date): Promise<Outflow[]> {
  const { rows } = await q.query<Record<string, any>>(
    `SELECT pi.id, pi.direction, pi.amount, pi.currency, pi.merchant_id, pi.invoice_id, pi.beneficiary_id, pi.settled_at,
            m.category AS merchant_category, m.name AS merchant_name, b.name AS payee_name, ba.account_name, inv.number AS invoice_number,
            ic.category AS override
       FROM payment_intents pi
       LEFT JOIN merchants m ON m.id = pi.merchant_id
       LEFT JOIN beneficiaries b ON b.id = pi.beneficiary_id
       LEFT JOIN bank_accounts ba ON ba.id = pi.bank_account_id
       LEFT JOIN invoices inv ON inv.id = pi.invoice_id
       LEFT JOIN intent_categories ic ON ic.intent_id = pi.id
      WHERE pi.party_id = $1 AND pi.status = 'SETTLED' AND pi.direction IN ('TRANSFER', 'WITHDRAWAL')
        AND pi.settled_at >= $2 AND pi.settled_at < $3
      ORDER BY pi.settled_at DESC`,
    [partyId, from, to],
  );
  return rows.map((r) => ({
    intentId: r.id,
    category:
      r.override ??
      categoryOf(
        { direction: r.direction, merchantId: r.merchant_id, invoiceId: r.invoice_id, beneficiaryId: r.beneficiary_id },
        r.merchant_category ? { category: r.merchant_category } : null,
      ),
    amount: r.amount,
    currency: String(r.currency).toUpperCase(),
    counterparty: r.merchant_name ?? r.payee_name ?? r.account_name ?? r.invoice_number ?? '',
    settledAt: r.settled_at,
  }));
}

/** Sum of the outflows matching `category` (when given) in `currency`, in scaled units. */
export function sumSpent(outflows: Outflow[], currency: string, category?: string): bigint {
  const decimals = decimalsFor(currency);
  return outflows
    .filter((o) => o.currency === currency && (category === undefined || o.category === category))
    .reduce((sum, o) => sum + toScaled(o.amount, decimals), 0n);
}

export function pctOf(spent: bigint, limit: bigint): number {
  return limit > 0n ? Number((spent * 10000n) / limit) / 100 : 0;
}

/**
 * Called by settlement inside the transaction that marks an intent settled.
 * Announces each threshold the month's spend has newly reached for the
 * intent's category and currency. A party with no budget there costs one
 * query and changes nothing; the alert insert's primary key makes re-running
 * for later settlements (or a replay) silent.
 */
export async function enqueueBudgetAlerts(q: Queryable, outbox: OutboxRepository, intent: PaymentIntent): Promise<void> {
  if (intent.direction === 'DEPOSIT') return;
  const currency = intent.currency.toUpperCase();
  const merchant = intent.merchantId
    ? (await q.query<{ category: string }>('SELECT category FROM merchants WHERE id = $1', [intent.merchantId])).rows[0] ?? null
    : null;
  const category = categoryOf(intent, merchant);

  const { rows } = await q.query<{ id: string; monthly_limit: string }>(
    'SELECT id, monthly_limit FROM budgets WHERE party_id = $1 AND category = $2 AND currency = $3',
    [intent.partyId, category, currency],
  );
  if (!rows[0]) return;

  const { month, from, to } = monthRange();
  const limit = toScaled(rows[0].monthly_limit, decimalsFor(currency));
  const spent = sumSpent(await listOutflows(q, intent.partyId, from, to), currency, category);
  for (const threshold of THRESHOLDS) {
    if (spent * 100n < limit * BigInt(threshold)) continue;
    const inserted = await q.query(
      'INSERT INTO budget_alerts (budget_id, month, threshold) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING budget_id',
      [rows[0].id, month, threshold],
    );
    if (!inserted.rows.length) continue;
    const decimals = decimalsFor(currency);
    await outbox.enqueue(q, {
      event: 'budget.threshold',
      partyId: intent.partyId,
      payload: {
        partyId: intent.partyId,
        category,
        currency,
        limit: rows[0].monthly_limit,
        spent: fromScaled(spent, decimals),
        threshold,
      },
    });
  }
}
