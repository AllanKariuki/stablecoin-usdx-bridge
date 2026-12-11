import { Injectable } from '@nestjs/common';
import { DbService } from '../db/db.service';

export interface UserPreferences {
  displayCurrency: string;
  locale: string;
  showCrypto: boolean;
}

export const DEFAULT_PREFERENCES: UserPreferences = { displayCurrency: 'USD', locale: 'en-KE', showCrypto: false };

@Injectable()
export class MeRepository {
  constructor(private readonly db: DbService) {}

  async getPreferences(partyId: string): Promise<UserPreferences> {
    const { rows } = await this.db.query<{ display_currency: string; locale: string; show_crypto: boolean }>(
      'SELECT display_currency, locale, show_crypto FROM user_preferences WHERE party_id = $1',
      [partyId],
    );
    return rows[0] ? { displayCurrency: rows[0].display_currency, locale: rows[0].locale, showCrypto: rows[0].show_crypto }
      : DEFAULT_PREFERENCES;
  }

  async setPreferences(partyId: string, prefs: UserPreferences): Promise<void> {
    await this.db.query(
      `INSERT INTO user_preferences (party_id, display_currency, locale, show_crypto) VALUES ($1, $2, $3, $4)
       ON CONFLICT (party_id) DO UPDATE
          SET display_currency = EXCLUDED.display_currency, locale = EXCLUDED.locale,
              show_crypto = EXCLUDED.show_crypto, updated_at = now()`,
      [partyId, prefs.displayCurrency, prefs.locale, prefs.showCrypto],
    );
  }
}
