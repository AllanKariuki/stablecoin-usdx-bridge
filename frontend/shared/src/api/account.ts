import { del, get, put } from './client';

/** services/identity's /me surface, via bff. Shapes mirror me.controller.ts. */
export interface AccountPreferences {
  displayCurrency: string;
  locale: string;
  /** Mass-market users see shillings and dollars first; crypto is opt-in. */
  showCrypto: boolean;
}

export interface AccountSession {
  id: string;
  ipAddress: string;
  started: string;
  lastAccess: string;
  clients: string[];
}

export interface AccountSecurity {
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  sessions: AccountSession[];
}

export const LOCALES: Array<{ value: string; label: string }> = [
  { value: 'en-KE', label: 'English (Kenya)' },
  { value: 'en-US', label: 'English (US)' },
  { value: 'en-GB', label: 'English (UK)' },
  { value: 'sw-KE', label: 'Kiswahili (Kenya)' },
];

export const accountApi = {
  preferences: () => get<AccountPreferences>('/me/preferences'),
  setPreferences: (prefs: AccountPreferences) => put<AccountPreferences>('/me/preferences', prefs),
  security: () => get<AccountSecurity>('/me/security'),
  revokeSession: (id: string) => del<{ id: string; revoked: true }>(`/me/sessions/${encodeURIComponent(id)}`),
};
