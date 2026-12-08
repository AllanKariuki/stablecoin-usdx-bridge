/**
 * Runtime configuration. Each app ships a public/runtime-config.js that sets
 * window.RUNTIME_CONFIG, so one built bundle can be pointed at a different
 * Keycloak/gateway by swapping that file at deploy time; VITE_* build-time
 * env is the fallback for tests and ad-hoc builds.
 */
export interface AppConfig {
  VITE_API_BASE_URL: string;
  VITE_KEYCLOAK_AUTHORITY: string;
  VITE_KEYCLOAK_CLIENT_ID: string;
  VITE_REDIRECT_URI: string;
  VITE_KEYCLOAK_POSTLOGOUT_URI: string;
  VITE_APP_WEBSOCKET_URL: string;
  /** Comma-separated feature keys switched off for this deployment (see FEATURE_KEYS). */
  VITE_DISABLED_FEATURES: string;
  /** 'false' until the licence is granted: the landing collects a waitlist instead of sign-ups. */
  VITE_REGISTRATION_OPEN: string;
  /** services/notifications' public origin (POST /public/waitlist; no gateway, no token). */
  VITE_NOTIFICATIONS_PUBLIC_URL: string;
  /** services/rms' public origin (GET /public/reserves). */
  VITE_RMS_PUBLIC_URL: string;
}

/** Modules that can be switched off. Launch profile: all of them. */
export const FEATURE_KEYS = ['loans', 'insurance', 'investments', 'trading', 'planning', 'bills', 'pos', 'usdx', 'crypto'] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];

declare global {
  interface Window {
    RUNTIME_CONFIG?: Partial<AppConfig>;
  }
}

const DEFAULTS: AppConfig = {
  VITE_API_BASE_URL: 'http://localhost:18082/api',
  VITE_KEYCLOAK_AUTHORITY: 'http://localhost:8080/realms/damp',
  VITE_KEYCLOAK_CLIENT_ID: 'damp-portal',
  VITE_REDIRECT_URI: 'http://localhost:5173/auth/callback',
  VITE_KEYCLOAK_POSTLOGOUT_URI: 'http://localhost:5173',
  VITE_APP_WEBSOCKET_URL: 'ws://localhost:13000/ws',
  VITE_DISABLED_FEATURES: '',
  VITE_REGISTRATION_OPEN: 'true',
  VITE_NOTIFICATIONS_PUBLIC_URL: 'http://localhost:13000',
  VITE_RMS_PUBLIC_URL: 'http://localhost:13005',
};

export function getConfig(): AppConfig {
  const runtime = (typeof window !== 'undefined' && window.RUNTIME_CONFIG) || {};
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  const pick = (key: keyof AppConfig) => runtime[key] || env[key] || DEFAULTS[key];
  return {
    VITE_API_BASE_URL: pick('VITE_API_BASE_URL'),
    VITE_KEYCLOAK_AUTHORITY: pick('VITE_KEYCLOAK_AUTHORITY'),
    VITE_KEYCLOAK_CLIENT_ID: pick('VITE_KEYCLOAK_CLIENT_ID'),
    VITE_REDIRECT_URI: pick('VITE_REDIRECT_URI'),
    VITE_KEYCLOAK_POSTLOGOUT_URI: pick('VITE_KEYCLOAK_POSTLOGOUT_URI'),
    VITE_APP_WEBSOCKET_URL: pick('VITE_APP_WEBSOCKET_URL'),
    VITE_DISABLED_FEATURES: pick('VITE_DISABLED_FEATURES'),
    VITE_REGISTRATION_OPEN: pick('VITE_REGISTRATION_OPEN'),
    VITE_NOTIFICATIONS_PUBLIC_URL: pick('VITE_NOTIFICATIONS_PUBLIC_URL'),
    VITE_RMS_PUBLIC_URL: pick('VITE_RMS_PUBLIC_URL'),
  };
}

/** False when the deployment lists the feature in VITE_DISABLED_FEATURES. */
export function featureEnabled(key: FeatureKey): boolean {
  return !getConfig().VITE_DISABLED_FEATURES.split(',').some((f) => f.trim() === key);
}

/** False once the launch profile closes sign-ups (VITE_REGISTRATION_OPEN=false). */
export function registrationOpen(): boolean {
  return getConfig().VITE_REGISTRATION_OPEN.trim().toLowerCase() !== 'false';
}
