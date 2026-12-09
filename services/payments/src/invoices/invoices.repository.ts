import { Injectable } from '@nestjs/common';
import { randomBytes, randomUUID } from 'node:crypto';
import { DbService, Queryable } from '../db/db.service';

export interface Invoice {
  id: string;
  number: string;
  issuerPartyId: string;
  payerPartyId: string;
  payerEmail: string;
  payerName: string;
  amount: string;
  currency: string;
  kind: 'INVOICE' | 'REQUEST' | 'CHARGE';
  merchantId: string | null;
  merchantName: string | null;
  status: 'DRAFT' | 'OPEN' | 'PAID' | 'VOID' | 'OVERDUE' | 'DECLINED';
  expiresAt: Date | null;
  dueDate: Date | null;
  description: string;
  lineItems: unknown[];
  /** Extra currencies the issuer takes besides `currency`, each priced by a price-lock. */
  acceptedCurrencies: string[];
  payToken: string | null;
  paidIntentId: string | null;
  paidAt: Date | null;
  createdAt: Date;
}

export interface PriceLock {
  id: string;
  invoiceId: string;
  partyId: string;
  currency: string;
  amount: string;
  rate: string;
  expiresAt: Date;
  usedAt: Date | null;
}

/** An OPEN request past its expiry: reported as EXPIRED, never rewritten. */
export function isExpired(invoice: Pick<Invoice, 'expiresAt'>): boolean {
  return !!invoice.expiresAt && invoice.expiresAt.getTime() <= Date.now();
}

@Injectable()
export class InvoicesRepository {
  constructor(private readonly db: DbService) {}

  /** `q` lets the controller write the invoice.issued event in the same transaction. */
  async create(
    input: {
      issuerPartyId: string;
      payerPartyId?: string;
      payerEmail?: string;
      payerName?: string;
      amount: string;
      currency: string;
      dueDate?: string | null;
      description?: string;
      lineItems?: unknown[];
      kind?: 'INVOICE' | 'REQUEST' | 'CHARGE';
      expiresAt?: Date | null;
      merchantId?: string;
      acceptedCurrencies?: string[];
    },
    q: Queryable = this.db,
  ): Promise<Invoice> {
    const { rows } = await q.query<Record<string, any>>(
      `INSERT INTO invoices
         (id, number, issuer_party_id, payer_party_id, payer_email, payer_name,
          amount, currency, status, due_date, description, line_items, pay_token, kind, expires_at, merchant_id,
          accepted_currencies)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'OPEN',$9,$10,$11,$12,$13,$14,$15,$16)
       RETURNING *`,
      [
        `inv_${randomUUID()}`,
        await this.nextNumber(q),
        input.issuerPartyId,
        input.payerPartyId ?? '',
        input.payerEmail ?? '',
        input.payerName ?? '',
        input.amount,
        input.currency,
        input.dueDate ?? null,
        input.description ?? '',
        JSON.stringify(input.lineItems ?? []),
        // 32 bytes of entropy. This token is a bearer credential for paying
        // exactly this invoice — it authorizes nothing else and is revoked by
        // voiding the invoice — but a guessable one would let anybody enumerate
        // who owes whom what.
        randomBytes(24).toString('base64url'),
        input.kind ?? 'INVOICE',
        input.expiresAt ?? null,
        input.merchantId ?? null,
        input.acceptedCurrencies ?? [],
      ],
    );
    return toInvoice(rows[0]);
  }

  async find(id: string): Promise<Invoice | null> {
    const { rows } = await this.db.query<Record<string, any>>('SELECT * FROM invoices WHERE id = $1', [id]);
    return rows[0] ? toInvoice(rows[0]) : null;
  }

  /**
   * Resolves a payment link.
   *
   * Only OPEN invoices resolve: a token for a paid or voided invoice returns
   * nothing, which is what makes voiding an effective revocation rather than
   * a label.
   */
  async findByToken(token: string): Promise<Invoice | null> {
    const { rows } = await this.db.query<Record<string, any>>(
      `SELECT i.*, m.name AS merchant_name FROM invoices i LEFT JOIN merchants m ON m.id = i.merchant_id
        WHERE i.pay_token = $1 AND i.status = 'OPEN' AND (i.expires_at IS NULL OR i.expires_at > now())`,
      [token],
    );
    return rows[0] ? toInvoice(rows[0]) : null;
  }

  /** `kind` omitted lists invoices and requests; POS charges have their own list. */
  async listIssued(partyId: string, kind?: string, limit = 50): Promise<Invoice[]> {
    const { rows } = await this.db.query<Record<string, any>>(
      "SELECT * FROM invoices WHERE issuer_party_id = $1 AND (kind = $3 OR ($3::text IS NULL AND kind <> 'CHARGE')) ORDER BY created_at DESC LIMIT $2",
      [partyId, limit, kind ?? null],
    );
    return rows.map(toInvoice);
  }

  async listForMerchant(merchantId: string, limit = 50): Promise<Invoice[]> {
    const { rows } = await this.db.query<Record<string, any>>(
      'SELECT * FROM invoices WHERE merchant_id = $1 ORDER BY created_at DESC LIMIT $2',
      [merchantId, limit],
    );
    return rows.map(toInvoice);
  }

  async listPayable(partyId: string, kind?: string, limit = 50): Promise<Invoice[]> {
    const { rows } = await this.db.query<Record<string, any>>(
      `SELECT * FROM invoices WHERE payer_party_id = $1 AND status = 'OPEN'
          AND (expires_at IS NULL OR expires_at > now()) AND ($3::text IS NULL OR kind = $3)
        ORDER BY due_date NULLS LAST, created_at DESC LIMIT $2`,
      [partyId, limit, kind ?? null],
    );
    return rows.map(toInvoice);
  }

  /**
   * Marks an invoice paid. Guarded on OPEN so a duplicate settlement callback
   * does not overwrite the intent that actually paid it with a later one.
   * Runs inside settlement's transaction, so an intent can no longer settle
   * while the invoice it paid stays OPEN.
   */
  async markPaid(invoiceId: string, intentId: string, q: Queryable = this.db): Promise<void> {
    await q.query(
      `UPDATE invoices SET status = 'PAID', paid_intent_id = $2, paid_at = now(), updated_at = now()
        WHERE id = $1 AND status = 'OPEN'`,
      [invoiceId, intentId],
    );
  }

  async createLock(
    input: { invoiceId: string; partyId: string; currency: string; amount: string; rate: string; ttlSeconds: number },
  ): Promise<PriceLock> {
    const { rows } = await this.db.query<Record<string, any>>(
      `INSERT INTO payment_price_locks (id, invoice_id, party_id, currency, amount, rate, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6, now() + make_interval(secs => $7)) RETURNING *`,
      [`pl_${randomUUID()}`, input.invoiceId, input.partyId, input.currency, input.amount, input.rate, input.ttlSeconds],
    );
    return toLock(rows[0]);
  }

  async findLock(id: string): Promise<PriceLock | null> {
    const { rows } = await this.db.query<Record<string, any>>('SELECT * FROM payment_price_locks WHERE id = $1', [id]);
    return rows[0] ? toLock(rows[0]) : null;
  }

  /** Spends a lock; runs in settlement's transaction beside markPaid. Guarded so a second spend is a no-op. */
  async markLockUsed(id: string, q: Queryable = this.db): Promise<void> {
    await q.query('UPDATE payment_price_locks SET used_at = now() WHERE id = $1 AND used_at IS NULL', [id]);
  }

  /**
   * Voids an invoice and returns the status it had, or null if there was no
   * DRAFT/OPEN invoice of this issuer's to void. `q` lets the controller
   * write the audit event in the same transaction.
   */
  async void(id: string, issuerPartyId: string, q: Queryable = this.db): Promise<string | null> {
    const { rows } = await q.query<{ before: string }>(
      `UPDATE invoices i SET status = 'VOID', pay_token = NULL, updated_at = now()
         FROM (SELECT id, status AS before FROM invoices WHERE id = $1 FOR UPDATE) prior
        WHERE i.id = prior.id AND i.issuer_party_id = $2 AND i.status IN ('DRAFT', 'OPEN')
        RETURNING prior.before`,
      [id, issuerPartyId],
    );
    return rows[0]?.before ?? null;
  }

  /**
   * A payer refusing a request: returns the prior status, or null unless the
   * row is an unexpired OPEN one addressed to this party. Clears pay_token
   * like void() so the link stops resolving.
   */
  async decline(id: string, payerPartyId: string, q: Queryable = this.db): Promise<Invoice | null> {
    const { rows } = await q.query<Record<string, any>>(
      `UPDATE invoices SET status = 'DECLINED', pay_token = NULL, updated_at = now()
        WHERE id = $1 AND payer_party_id = $2 AND status = 'OPEN' AND (expires_at IS NULL OR expires_at > now())
        RETURNING *`,
      [id, payerPartyId],
    );
    return rows[0] ? toInvoice(rows[0]) : null;
  }

  /**
   * Invoice numbers are sequential per year and human-facing — "INV-2026-0042"
   * is what somebody quotes on a phone call. A UUID would be correct and
   * useless for that.
   */
  private async nextNumber(q: Queryable): Promise<string> {
    const year = new Date().getUTCFullYear();
    const { rows } = await q.query<{ count: string }>(
      `SELECT count(*) FROM invoices WHERE number LIKE $1`,
      [`INV-${year}-%`],
    );
    return `INV-${year}-${String(Number(rows[0].count) + 1).padStart(4, '0')}`;
  }
}

function toInvoice(row: Record<string, any>): Invoice {
  return {
    id: row.id,
    number: row.number,
    issuerPartyId: row.issuer_party_id,
    payerPartyId: row.payer_party_id,
    payerEmail: row.payer_email,
    payerName: row.payer_name,
    amount: row.amount,
    currency: row.currency,
    kind: row.kind,
    merchantId: row.merchant_id ?? null,
    merchantName: row.merchant_name ?? null,
    status: row.status,
    expiresAt: row.expires_at,
    dueDate: row.due_date,
    description: row.description,
    lineItems: row.line_items ?? [],
    acceptedCurrencies: row.accepted_currencies ?? [],
    payToken: row.pay_token,
    paidIntentId: row.paid_intent_id,
    paidAt: row.paid_at,
    createdAt: row.created_at,
  };
}

function toLock(row: Record<string, any>): PriceLock {
  return {
    id: row.id,
    invoiceId: row.invoice_id,
    partyId: row.party_id,
    currency: row.currency,
    amount: row.amount,
    rate: row.rate,
    expiresAt: row.expires_at,
    usedAt: row.used_at,
  };
}
