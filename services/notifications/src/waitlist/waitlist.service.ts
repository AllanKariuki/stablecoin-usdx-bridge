import { BadRequestException, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DbService } from '../db/db.service';

export const HOLDS_DOLLARS = ['YES_USDT', 'YES_FREELANCE', 'YES_FAMILY_ABROAD', 'NO'];

const KE_PHONE = /^(?:\+?254|0)([71]\d{8})$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const RATE_LIMIT = 5;
const RATE_WINDOW_MS = 60_000;

export interface WaitlistInput {
  name?: unknown;
  phone?: unknown;
  email?: unknown;
  holdsDollars?: unknown;
  source?: unknown;
  consent?: unknown;
  website?: unknown;
}

@Injectable()
export class WaitlistService {
  // shortcut: in-memory per-IP counter, so it is per replica and keys on req.ip (the proxy's address
  // unless trust proxy is set); move to a shared store (Redis) when this runs on more than one replica.
  private readonly hits = new Map<string, number[]>();

  constructor(private readonly db: DbService) {}

  private throttle(ip: string): void {
    const now = Date.now();
    const recent = (this.hits.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
    if (recent.length >= RATE_LIMIT) throw new HttpException('too many requests', HttpStatus.TOO_MANY_REQUESTS);
    this.hits.set(ip, [...recent, now]);
  }

  /** Stores a signup. Honeypot hits and duplicates return normally, so nothing reveals who is on the list. */
  async join(ip: string, body: WaitlistInput): Promise<void> {
    this.throttle(ip);
    if (typeof body?.website === 'string' && body.website !== '') return;

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (name.length < 1 || name.length > 80) throw new BadRequestException('name must be 1-80 characters');

    const phoneRaw = typeof body.phone === 'string' ? body.phone.replace(/[\s-]/g, '') : '';
    const phoneMatch = phoneRaw ? KE_PHONE.exec(phoneRaw) : null;
    if (phoneRaw && !phoneMatch) throw new BadRequestException('phone must be a Kenyan mobile number');
    const phone = phoneMatch ? `254${phoneMatch[1]}` : null;

    const emailRaw = typeof body.email === 'string' ? body.email.trim() : '';
    if (emailRaw && (!EMAIL.test(emailRaw) || emailRaw.length > 254)) throw new BadRequestException('email is not valid');
    const email = emailRaw || null;
    if (!phone && !email) throw new BadRequestException('give a phone number or an email');

    if (typeof body.holdsDollars !== 'string' || !HOLDS_DOLLARS.includes(body.holdsDollars)) {
      throw new BadRequestException(`holdsDollars must be one of ${HOLDS_DOLLARS.join(', ')}`);
    }
    if (body.consent !== true) throw new BadRequestException('consent is required');
    const source = typeof body.source === 'string' && body.source ? body.source.slice(0, 100) : null;

    await this.db.query(
      `INSERT INTO waitlist (id, name, phone, email, holds_dollars, source, consent)
       VALUES ($1, $2, $3, $4, $5, $6, true)
       ON CONFLICT DO NOTHING`,
      [`wl_${randomUUID()}`, name, phone, email, body.holdsDollars, source],
    );
  }

  async list() {
    const { rows } = await this.db.query<{
      name: string;
      phone: string | null;
      email: string | null;
      holds_dollars: string;
      source: string | null;
      created_at: Date;
    }>('SELECT name, phone, email, holds_dollars, source, created_at FROM waitlist ORDER BY created_at');
    return rows;
  }
}

/** One CSV field; a leading = + - @ is neutralised so a name cannot become a spreadsheet formula. */
const cell = (v: string | null) => {
  const s = v ?? '';
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function toCsv(rows: Awaited<ReturnType<WaitlistService['list']>>): string {
  const lines = rows.map((r) =>
    [r.name, r.phone, r.email, r.holds_dollars, r.source, r.created_at.toISOString()].map(cell).join(','),
  );
  return ['name,phone,email,holds_dollars,source,created_at', ...lines].join('\n') + '\n';
}
