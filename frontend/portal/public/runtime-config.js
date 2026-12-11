window.RUNTIME_CONFIG = {
    VITE_API_BASE_URL: 'http://localhost:18082/api',
    VITE_KEYCLOAK_CLIENT_ID: 'damp-portal',
    VITE_KEYCLOAK_AUTHORITY: 'http://localhost:8080/realms/damp',
    VITE_REDIRECT_URI: 'http://localhost:5173/auth/callback',
    VITE_KEYCLOAK_POSTLOGOUT_URI: 'http://localhost:5173',
    VITE_APP_WEBSOCKET_URL: 'ws://localhost:13000/ws',
    // Comma-separated modules to switch off. Launch profile: loans,insurance,investments,trading,planning,bills,pos,usdx,crypto
    VITE_DISABLED_FEATURES: '',
    // 'false' until the Central Bank of Kenya licence is granted: the landing collects a waitlist instead of sign-ups.
    // Pair with REGISTRATION_OPEN=false when running scripts/keycloak-sync.sh.
    VITE_REGISTRATION_OPEN: 'true',
    // Public (no-gateway) origins: services/notifications' POST /public/waitlist and services/rms' GET /public/reserves.
    // Each service's PUBLIC_CORS_ORIGIN must name this portal's origin.
    VITE_NOTIFICATIONS_PUBLIC_URL: 'http://localhost:13000',
    VITE_RMS_PUBLIC_URL: 'http://localhost:13005',
}