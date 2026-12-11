import { Injectable } from '@nestjs/common';
import { DbService } from '../db/db.service';

export interface UserPreferences {
  displayCurrency: string;
  locale: string;
}

export const DEFAULT_PREFERENCES: UserPreferences = { displayCurrency: 'USD', locale: 'en-KE' };

@Injectable()
export class MeRepository {
  constructor(private readonly db: DbService) {}

  async getPreferences(partyId: string): Promise<UserPreferences> {
    const { rows } = await this.db.query<{ display_currency: string; locale: string }>(
      'SELECT display_currency, locale FROM user_preferences WHERE party_id = $1',
      [partyId],
    );
    return rows[0] ? { displayCurrency: rows[0].display_currency, locale: rows[0].locale } : DEFAULT_PREFERENCES;
  }

  async setPreferences(partyId: string, prefs: UserPreferences): Promise<void> {
    await this.db.query(
      `INSERT INTO user_preferences (party_id, display_currency, locale) VALUES ($1, $2, $3)
       ON CONFLICT (party_id) DO UPDATE
          SET display_currency = EXCLUDED.display_currency, locale = EXCLUDED.locale, updated_at = now()`,
      [partyId, prefs.displayCurrency, prefs.locale],
    );
  }
}
