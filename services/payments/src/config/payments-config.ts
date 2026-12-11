import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUrl, Max, Min } from 'class-validator';

/**
 * payments' environment surface. Field names double as env var names — see
 * services/rms/src/config/rms-config.ts and shared/go/platform/config.go for
 * the same pattern in both languages.
 */
export class PaymentsConfig {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT = 3003; // per docs/building-plan.md's port map

  /** The portal origin allowed to resolve payment links from a browser. */
  @IsString()
  PUBLIC_CORS_ORIGIN = 'http://localhost:5173';

  @IsString()
  @IsIn(['debug', 'info', 'warn', 'error'])
  LOG_LEVEL = 'info';

  @IsString()
  @IsNotEmpty()
  DATABASE_URL!: string;

  // Every intent that settles does so by calling core-ledger. payments owns
  // no balance.
  @IsUrl({ require_tld: false })
  @IsNotEmpty()
  CORE_LEDGER_URL!: string;

  // --- KYC gate (H5). Every intent creation checks the party's tier against
  // KYC_MIN_TIER_FIAT before any write or core-ledger call; KycGate calls
  // kyc's GET /internal/parties/:partyId/tier with this base URL. Empty is a
  // deliberate failure: the gate fails CLOSED (503 KYC_UNAVAILABLE) on every
  // intent rather than moving money past an unconfigured check.
  @IsString()
  KYC_URL = '';

  // The tier name (from kyc's kyc_tiers seed) every intent requires.
  // TIER_1 is the first non-zero tier: TIER_0 can do nothing by construction.
  @IsString()
  @IsNotEmpty()
  KYC_MIN_TIER_FIAT = 'TIER_1';

  // Payment requests addressed by email resolve the payer through identity's
  // GET /internal/parties/by-email (svc-payments holds identity.resolve).
  // Empty skips the lookup: the request's link still works.
  @IsString()
  IDENTITY_URL = '';

  // The indicative rates board (pricing's GET /rates, svc-payments holds
  // pricing.read): the reference rate an invoice's alternative-currency
  // price-lock is computed from. Empty refuses every price-lock with 503 —
  // there is no fallback rate to invent.
  @IsString()
  PRICING_URL = '';

  // --- Service-to-service auth (H2). Every core-ledger call carries
  // payments' own service-account token; core-ledger verifies it and checks
  // ledger.settlement.
  @IsString()
  @IsNotEmpty()
  SERVICE_CLIENT_ID!: string;

  @IsString()
  @IsNotEmpty()
  SERVICE_CLIENT_SECRET!: string;

  @IsUrl({ require_tld: false })
  @IsNotEmpty()
  KEYCLOAK_BASE_URL!: string;

  @IsString()
  KEYCLOAK_REALM = 'damp';

  // --- Inbound service-to-service auth (H3). Every request to payments must
  // carry a service-account JWT whose audience is the `payments` resource
  // client; AUTH_AUDIENCE names that client and AUTH_ISSUER_URL is where its
  // keys come from. Both required — there is no unauthenticated mode (the
  // rail callback is @Public but still checks RAIL_CALLBACK_SECRET).
  @IsUrl({ require_tld: false })
  @IsNotEmpty()
  AUTH_ISSUER_URL!: string;

  @IsString()
  @IsNotEmpty()
  AUTH_AUDIENCE = 'payments';

  // Where the outbox relay delivers payment events. Empty is fine: events
  // queue in the outbox and are delivered once it is set. Either way a
  // notification can never fail a settlement that already happened.
  @IsString()
  NOTIFICATIONS_URL = '';

  // How often the relay sweeps for due events. Each commit that writes one
  // also kicks the relay immediately, so this bounds retry latency, not the
  // normal case.
  @Type(() => Number)
  @IsInt()
  @Min(1)
  OUTBOX_RELAY_SECONDS = 5;

  // How often the conversion poller sweeps CONVERTING intents — payments
  // funded from a USD-X wallet, waiting on the redemption burn saga. A burn
  // takes minutes to confirm, so this bounds latency, not correctness: the
  // poll is idempotent and the saga itself is polled in the ledger.
  @Type(() => Number)
  @IsInt()
  @Min(1)
  CONVERTING_POLL_SECONDS = 10;

  // How often the scheduler sweeps for due scheduled payments. A payment runs
  // up to this late; it never runs twice (see src/scheduled).
  @Type(() => Number)
  @IsInt()
  @Min(1)
  SCHEDULE_POLL_SECONDS = 30;

  // How often the loan poller sweeps for overdue installments and defaults.
  // Day-granular rules, so minutes of lateness are immaterial.
  @Type(() => Number)
  @IsInt()
  @Min(1)
  LOAN_POLL_SECONDS = 300;

  // A loan whose principal is above this (a decimal string, compared in the
  // loan's own currency) needs two distinct underwriters to approve it.
  @IsString()
  @IsNotEmpty()
  LOAN_DUAL_APPROVAL_THRESHOLD = '100000';

  // The withdrawal promise (founder/offer.md): an M-Pesa withdrawal still not
  // settled after PROMISE_MINUTES is refunded its DAMP fee and credited
  // PROMISE_CREDIT_KES. The poller sweeps every PROMISE_POLL_SECONDS; a payout
  // is that much later than the deadline, never earlier.
  @Type(() => Number)
  @IsInt()
  @Min(1)
  PROMISE_POLL_SECONDS = 60;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  PROMISE_MINUTES = 30;

  @IsString()
  @IsNotEmpty()
  PROMISE_CREDIT_KES = '100';

  // --- M-Pesa charges, passed through at cost (founder/pricing.md). Each is a
  // JSON array of {"max":"100","fee":"0"} bands in KES with inclusive upper
  // bounds, copied from Safaricom's published business tariff. B2C is paid by
  // the customer on top of a withdrawal; C2B is paid by the customer to
  // Safaricom when they top up, so it is only displayed. Empty = no charge.
  @IsString()
  MPESA_TARIFF_B2C = '';

  @IsString()
  MPESA_TARIFF_C2B = '';

  // First round trip free: until this ISO date (unset = off), a party's first
  // M-Pesa withdrawal of at most PROMO_FIRST_ROUND_TRIP_MAX_KES has its B2C
  // charge waived, and their first top-up of at most that has its C2B charge
  // credited back.
  @IsString()
  PROMO_FIRST_ROUND_TRIP_UNTIL = '';

  @IsString()
  @IsNotEmpty()
  PROMO_FIRST_ROUND_TRIP_MAX_KES = '100';

  // --- The merchant fee (founder/pricing.md): charged on each receipt a WALLET
  // merchant settles, in the currency received. A receipt up to FREE_UNDER_KES
  // (at pricing's reference rate) is free; above it the tier's bps apply,
  // capped at CAP_KES. FOUNDING merchants pay nothing for six months, and
  // staff can flag at most MERCHANT_FOUNDING_MAX of them. The poller posts
  // any fee the settlement itself did not.
  @Type(() => Number)
  @IsInt()
  @Min(0)
  MERCHANT_FEE_STARTER_BPS = 50;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  MERCHANT_FEE_BUSINESS_BPS = 40;

  @IsString()
  @IsNotEmpty()
  MERCHANT_FEE_FREE_UNDER_KES = '500';

  @IsString()
  @IsNotEmpty()
  MERCHANT_FEE_CAP_KES = '200';

  @Type(() => Number)
  @IsInt()
  @Min(0)
  MERCHANT_FOUNDING_MAX = 50;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  MERCHANT_FEE_POLL_SECONDS = 60;

  // Attempts before an event is marked DEAD. Backoff caps at five minutes, so
  // the default of 100 rides out roughly eight hours of notifications being
  // unreachable.
  @Type(() => Number)
  @IsInt()
  @Min(1)
  OUTBOX_MAX_ATTEMPTS = 100;

  // Where payment links point. Not the API base — a link goes in an email and
  // is opened in a browser.
  @IsString()
  PUBLIC_APP_URL = 'http://localhost:5173';

  // --- M-Pesa (Daraja sandbox) ---
  //
  // Chosen because it is free and self-service, which is the plan's test for
  // whether a real integration belongs in a phase at all. Unconfigured is a
  // normal state: RailRegistry simply does not register this rail, and an
  // intent that needs it is refused with RAIL_UNAVAILABLE rather than settled
  // against a stub.
  @IsUrl({ require_tld: false })
  MPESA_BASE_URL = 'https://sandbox.safaricom.co.ke';

  @IsOptional()
  @IsString()
  MPESA_CONSUMER_KEY = '';

  @IsOptional()
  @IsString()
  MPESA_CONSUMER_SECRET = '';

  @IsOptional()
  @IsString()
  MPESA_SHORTCODE = '';

  @IsOptional()
  @IsString()
  MPESA_PASSKEY = '';

  // --- M-Pesa B2C (payouts) ---
  //
  // Daraja's B2C API authenticates as the initiator configured in the portal,
  // not as the business shortcode: InitiatorName is that account's username,
  // and SecurityCredential is its password encrypted with Safaricom's public
  // certificate. The portal generates the encrypted value; it is used
  // verbatim here and never logged. Both are needed only for payouts — STK
  // deposits are unaffected — so leaving them blank keeps the rail usable for
  // collection and refuses disbursement with RAIL_UNAVAILABLE.
  @IsOptional()
  @IsString()
  MPESA_INITIATOR_NAME = '';

  @IsOptional()
  @IsString()
  MPESA_SECURITY_CREDENTIAL = '';

  // Must be publicly reachable for Daraja to POST to it — an ngrok tunnel in
  // local development. An unreachable callback URL is the single most common
  // reason an STK push appears to hang forever.
  @IsOptional()
  @IsString()
  MPESA_CALLBACK_URL = '';

  // Shared secret a rail must present on POST /rails/:rail/callback, as
  // `?token=` (Daraja cannot send headers, so it goes in MPESA_CALLBACK_URL)
  // or an `x-rail-callback-token` header. Empty means the HTTP callback route
  // rejects everything: unauthenticated settlement is not a usable default.
  // The stub rail settles in-process and does not need it.
  @IsString()
  RAIL_CALLBACK_SECRET = '';

  // The stub rail settles an intent with no real money moving — it books
  // ledger credit for fiat that never arrived. Off unless a deployment opts in
  // explicitly (services/payments/.env turns it on for local development).
  // envalid-style boolean parsing is done here by hand because class-
  // transformer's implicit Boolean() conversion would read the string "false"
  // as true.
  @Transform(({ obj, key }) => {
    const raw = (obj as Record<string, unknown>)[key];
    return raw === true || String(raw).toLowerCase() === 'true';
  })
  @IsBoolean()
  STUB_RAIL_ENABLED = false;

  // services/audit-trail's base URL. The audit relay drains audit_outbox to
  // its POST /internal/events; empty means events wait, durably, until set.
  @IsString()
  AUDIT_TRAIL_URL = '';

  // Bearer token audit-trail's INGEST_TOKEN expects.
  @IsString()
  AUDIT_TRAIL_TOKEN = '';
}
