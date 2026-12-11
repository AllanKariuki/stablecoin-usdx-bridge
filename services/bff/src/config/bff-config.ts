import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNotEmpty, IsString, IsUrl, Max, Min } from 'class-validator';

/**
 * bff's environment surface. Field names double as the env var names —
 * @damp/nest-platform's PlatformConfigModule reads process.env straight
 * into these and collects every missing/invalid one into a single error at
 * boot (see shared/go/platform/config.go's LoadConfig for the Go
 * equivalent this mirrors).
 */
export class BffConfig {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT = 3002; // per docs/building-plan.md's port map: identity 3001, bff 3002

  @IsString()
  @IsIn(['debug', 'info', 'warn', 'error'])
  LOG_LEVEL = 'info';

  // core-ledger is the one backend bff *reshapes* for — the camelCase and
  // Money translation, and the cross-wallet aggregations core-ledger has no
  // endpoint for.
  @IsUrl({ require_tld: false })
  @IsNotEmpty()
  CORE_LEDGER_URL!: string;

  // --- Service-to-service auth (H2). Every core-ledger call (the client
  // above and the operations proxy) carries bff's own service-account
  // token; core-ledger verifies it and checks ledger.user-proxy.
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

  // Explorer links for the saga's tx hashes, `{hash}` substituted. Server
  // config rather than frontend config because which network a hash lives on
  // is a property of the core-ledger this bff talks to. Empty disables the
  // link for that chain (the hash is still shown).
  @IsString()
  ETHEREUM_EXPLORER_TX_URL = 'https://sepolia.etherscan.io/tx/{hash}';

  @IsString()
  SOLANA_EXPLORER_TX_URL = 'https://explorer.solana.com/tx/{hash}?cluster=devnet';

  // P4's two services are forwarded to rather than reshaped: they already
  // emit camelCase and the Money shape, so a translation layer here would be
  // a second place for the two to disagree. Empty is a supported state — the
  // proxy answers 503 with a readable reason, which is the honest response
  // for a feature this environment does not run.
  @IsString()
  PAYMENTS_URL = '';

  @IsString()
  NOTIFICATIONS_URL = '';

  // The account centre's /me routes live in identity.
  @IsString()
  IDENTITY_URL = '';

  // P5. Same treatment: forwarded, not reshaped, and empty is a supported
  // state that answers 503 with a readable reason.
  @IsString()
  WORKFLOW_URL = '';

  @IsString()
  KYC_URL = '';

  // --- KYC gate (H5). The money-movement routes (POST /issuances,
  // /redemptions, /bridges, /transfers) check the caller's tier against this
  // before any core-ledger call; KycGate calls kyc's
  // GET /internal/parties/:partyId/tier with KYC_URL as its base. The
  // operator-only /deposits and /withdrawals are deliberately NOT gated:
  // an operator adjusts any wallet by design. Empty KYC_URL fails closed
  // (503 KYC_UNAVAILABLE) on the gated routes.
  @IsString()
  @IsNotEmpty()
  KYC_MIN_TIER_ISSUANCE = 'TIER_1';

  @IsString()
  COMPLIANCE_URL = '';

  // P7.
  @IsString()
  REPORTING_URL = '';

  @IsString()
  AUDIT_TRAIL_URL = '';

  // P3's services/rms (reserve status, targets, custodians, attestations),
  // for the Ops Console's treasury workspace. rms listens on 3005 (see
  // services/rms/src/config). Empty answers 503 like the others.
  @IsString()
  RMS_URL = '';

  // services/pricing's pair policy and indicative rates, for the Ops
  // Console's treasury workspace. pricing listens on 3009 (see
  // services/pricing/src/config). Empty answers 503 like the others.
  @IsString()
  PRICING_URL = '';
}
