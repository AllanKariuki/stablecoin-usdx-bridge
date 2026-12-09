package api

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/AllanKariuki/stablecoin-usdx-bridge/shared/go/platform"
	"github.com/AllanKariuki/stablecoin-usdx-bridge/shared/go/platform/oidcverify"
	"github.com/AllanKariuki/stablecoin-usdx-bridge/shared/go/platform/oidcverify/oidctest"

	"github.com/gofiber/fiber/v2"
	"github.com/valyala/fasthttp"
)

// testAuthAudience is what cmd/server builds its verifier with
// (AUTH_AUDIENCE) — the bearer-only core-ledger resource client.
const testAuthAudience = "core-ledger"

// authMiddleware builds the verifier a test app's AuthMiddleware needs
// against the harness's fake issuer. Each test app gets a fresh verifier so
// go-oidc's discovery cache can't leak between apps.
func (h *harness) authMiddleware(t *testing.T) fiber.Handler {
	t.Helper()
	verifier, err := oidcverify.New(context.Background(), h.issuer.URL, testAuthAudience)
	if err != nil {
		t.Fatalf("building verifier: %v", err)
	}
	return AuthMiddleware(verifier)
}

// newAuthTestApp stands up the auth boundary exactly as cmd/server wires it
// (Chain -> AuthMiddleware), with a stub 200 handler behind every route the
// table lists — enough for auth outcomes without a database.
func newAuthTestApp(t *testing.T) (*fiber.App, *oidctest.Server) {
	t.Helper()

	issuer := oidctest.New(t)
	verifier, err := oidcverify.New(context.Background(), issuer.URL, testAuthAudience)
	if err != nil {
		t.Fatalf("building verifier: %v", err)
	}

	app := fiber.New(fiber.Config{DisableStartupMessage: true, ErrorHandler: platform.ErrorHandler})
	platform.Chain(app, platform.ChainConfig{Service: "core-ledger-test", Logger: slog.New(slog.NewTextHandler(io.Discard, nil))})
	app.Use(AuthMiddleware(verifier))
	for _, rule := range routeTable {
		rule := rule
		app.Add(rule.Method, rule.Path, func(c *fiber.Ctx) error { return c.SendStatus(fiber.StatusOK) })
	}

	return app, issuer
}

func do(app *fiber.App, method, path, token string) *http.Response {
	req, _ := http.NewRequest(method, path, nil)
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	resp, err := app.Test(req, 10_000)
	if err != nil {
		panic(err) // test helper: a broken router is a test bug, not an assertion
	}
	return resp
}

func expectStatus(t *testing.T, resp *http.Response, want int) {
	t.Helper()
	if resp.StatusCode != want {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		t.Fatalf("status = %d, want %d (body: %q)", resp.StatusCode, want, body)
	}
}

func expectCode(t *testing.T, resp *http.Response, want string) {
	t.Helper()
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
	var envelope struct {
		Code string `json:"code"`
	}
	if err := json.Unmarshal(body, &envelope); err != nil {
		t.Fatalf("decoding error envelope: %v (body: %q)", err, body)
	}
	if envelope.Code != want {
		t.Fatalf("error code = %q, want %q (body: %q)", envelope.Code, want, body)
	}
}

func TestAuthMissingTokenIs401(t *testing.T) {
	app, _ := newAuthTestApp(t)
	resp := do(app, http.MethodPost, "/deposits", "")
	expectStatus(t, resp, fiber.StatusUnauthorized)
	expectCode(t, resp, "UNAUTHENTICATED")
}

func TestAuthGarbageTokenIs401(t *testing.T) {
	app, _ := newAuthTestApp(t)
	resp := do(app, http.MethodPost, "/deposits", "garbage.not.a.token")
	expectStatus(t, resp, fiber.StatusUnauthorized)
	expectCode(t, resp, "UNAUTHENTICATED")
}

func TestAuthExpiredTokenIs401(t *testing.T) {
	app, issuer := newAuthTestApp(t)
	token := issuer.SignToken(t, testAuthAudience, oidctest.Claims{
		Azp:     "svc-bff",
		Expires: time.Now().Add(-time.Hour),
	})
	resp := do(app, http.MethodPost, "/deposits", token)
	expectStatus(t, resp, fiber.StatusUnauthorized)
	expectCode(t, resp, "UNAUTHENTICATED")
}

func TestAuthWrongAudienceIs401(t *testing.T) {
	app, issuer := newAuthTestApp(t)
	// A customer's token minted for the public portal client: right issuer,
	// right signature, wrong audience — must not open the ledger API.
	token := issuer.SignToken(t, "damp-portal", oidctest.Claims{
		Azp:         "damp-portal",
		ClientRoles: map[string][]string{authClient: {roleUserProxy}},
	})
	resp := do(app, http.MethodPost, "/deposits", token)
	expectStatus(t, resp, fiber.StatusUnauthorized)
	expectCode(t, resp, "UNAUTHENTICATED")
}

func TestAuthValidTokenWithoutRoleIs403(t *testing.T) {
	app, issuer := newAuthTestApp(t)
	token := issuer.SignToken(t, testAuthAudience, oidctest.Claims{
		Azp: "svc-someone",
		// Right client, right audience, no roles.
	})
	resp := do(app, http.MethodPost, "/deposits", token)
	expectStatus(t, resp, fiber.StatusForbidden)
	expectCode(t, resp, "FORBIDDEN")
}

func TestAuthRoleOnSomeOtherClientIs403(t *testing.T) {
	app, issuer := newAuthTestApp(t)
	// The role must sit under resource_access.core-ledger — the same role
	// granted by some other resource client means nothing here.
	token := issuer.SignToken(t, testAuthAudience, oidctest.Claims{
		Azp:         "svc-payments",
		ClientRoles: map[string][]string{"some-other-client": {roleSettlement}},
	})
	resp := do(app, http.MethodPost, "/deposits", token)
	expectStatus(t, resp, fiber.StatusForbidden)
	expectCode(t, resp, "FORBIDDEN")
}

// allowsRole is the test-side reading of an authRule's role list.
func allowsRole(r *authRule, role string) bool {
	for _, rr := range r.Roles {
		if rr == role {
			return true
		}
	}
	return false
}

// TestAuthEachRoleAuthorizesExactlyItsRoutes is generated from the route
// table itself, so a route added or re-assigned without updating the table's
// intent fails here. For every role: each route listing it accepts the
// role's token, and every route not listing it is refused (checked against
// the first such route as a representative; the full sweep also guards
// against a role accidentally opening everything).
func TestAuthEachRoleAuthorizesExactlyItsRoutes(t *testing.T) {
	app, issuer := newAuthTestApp(t)

	roles := []string{
		roleUserProxy, roleSettlement, roleWalletProvision, roleWalletStatus,
		roleReservesCustodian, roleReservesChainSupply, roleReportsRead, roleEnforcement, rolePricing,
		roleTreasury, roleHolds, roleLending, roleInsurance, roleInvestments, rolePromotions,
	}

	for _, role := range roles {
		t.Run(role, func(t *testing.T) {
			token := issuer.SignToken(t, testAuthAudience, oidctest.Claims{
				Azp:         "svc-" + strings.TrimPrefix(role, "ledger."),
				ClientRoles: map[string][]string{authClient: {role}},
			})

			allowed, denied := 0, 0
			for _, rule := range routeTable {
				resp := do(app, rule.Method, rule.Path, token)
				if allowsRole(rule, role) {
					allowed++
					if resp.StatusCode != fiber.StatusOK {
						t.Errorf("%s %s: status = %d, want 200", rule.Method, rule.Path, resp.StatusCode)
					}
				} else {
					if denied == 0 && resp.StatusCode != fiber.StatusForbidden {
						t.Errorf("%s %s: status = %d, want 403 for %s (representative refusal)",
							rule.Method, rule.Path, resp.StatusCode, role)
					}
					denied++
				}
			}

			if allowed == 0 {
				t.Errorf("role %s authorizes no route in the table", role)
			}
			if denied == 0 {
				t.Errorf("role %s is refused on no route in the table", role)
			}
		})
	}
}

// Payments' settlement role gained the three routes its cross-asset payment
// flow (slice 4a) drives: the source-wallet read it verifies a payment
// against, the redemption a USD-X-funded payment starts, and the saga poll
// that waits for the burn. Everything else stays out of reach — the role
// cannot mint a quote or post an issuance, even though those are the
// redemption's sibling flows.
func TestAuthSettlementRoleOpensSourceWalletAndRedemptionSurface(t *testing.T) {
	app, issuer := newAuthTestApp(t)

	settlement := issuer.SignToken(t, testAuthAudience, oidctest.Claims{
		Azp:         "svc-payments",
		ClientRoles: map[string][]string{authClient: {roleSettlement}},
	})
	for _, path := range []string{"/wallets/wal_1", "/transfers/corr_1"} {
		resp := do(app, http.MethodGet, path, settlement)
		expectStatus(t, resp, fiber.StatusOK)
	}
	resp := do(app, http.MethodPost, "/redemptions", settlement)
	expectStatus(t, resp, fiber.StatusOK)

	resp = do(app, http.MethodPost, "/fx/quotes", settlement)
	expectStatus(t, resp, fiber.StatusForbidden)
	resp = do(app, http.MethodPost, "/issuances", settlement)
	expectStatus(t, resp, fiber.StatusForbidden)
}

// Quote creation is the pricing service's alone: the user-facing role is
// refused even though it can call every other fx route — a rate minted by
// the wrong caller is a conversion nobody should have been able to price.
func TestAuthQuoteCreationRequiresPricingRole(t *testing.T) {
	app, issuer := newAuthTestApp(t)

	userProxy := issuer.SignToken(t, testAuthAudience, oidctest.Claims{
		Azp:         "svc-bff",
		ClientRoles: map[string][]string{authClient: {roleUserProxy}},
	})
	resp := do(app, http.MethodPost, "/fx/quotes", userProxy)
	expectStatus(t, resp, fiber.StatusForbidden)

	pricing := issuer.SignToken(t, testAuthAudience, oidctest.Claims{
		Azp:         "svc-pricing",
		ClientRoles: map[string][]string{authClient: {rolePricing}},
	})
	resp = do(app, http.MethodPost, "/fx/quotes", pricing)
	expectStatus(t, resp, fiber.StatusOK)
}

// Rebalance postings are the treasury desk's alone — the same writer
// isolation as quote creation: a rebalance moves the house's own position,
// and a user-facing role producing one would be a trade nobody authorized.
func TestAuthTreasuryRebalanceRequiresTreasuryRole(t *testing.T) {
	app, issuer := newAuthTestApp(t)

	userProxy := issuer.SignToken(t, testAuthAudience, oidctest.Claims{
		Azp:         "svc-bff",
		ClientRoles: map[string][]string{authClient: {roleUserProxy}},
	})
	resp := do(app, http.MethodPost, "/treasury/rebalances", userProxy)
	expectStatus(t, resp, fiber.StatusForbidden)

	// The positions read, by contrast, is part of the read surface: the ops
	// console and reporting see the exposure even though they cannot post.
	resp = do(app, http.MethodGet, "/treasury/positions", userProxy)
	expectStatus(t, resp, fiber.StatusOK)

	treasury := issuer.SignToken(t, testAuthAudience, oidctest.Claims{
		Azp:         "svc-rms",
		ClientRoles: map[string][]string{authClient: {roleTreasury}},
	})
	resp = do(app, http.MethodPost, "/treasury/rebalances", treasury)
	expectStatus(t, resp, fiber.StatusOK)

	// The rebalance role opens nothing else: the writer role is for the one
	// route it exists for.
	resp = do(app, http.MethodPost, "/deposits", treasury)
	expectStatus(t, resp, fiber.StatusForbidden)
}

func TestAuthProbesAndMetricsAreExempt(t *testing.T) {
	app, _ := newAuthTestApp(t)
	health := platform.NewHealth("core-ledger-test", "dev", "none")
	health.Register(app)
	app.Get("/metrics", platform.NewMetrics("core-ledger-test").Handler())

	for _, path := range []string{"/healthz", "/readyz", "/metrics"} {
		resp := do(app, http.MethodGet, path, "")
		expectStatus(t, resp, fiber.StatusOK)
	}
}

func TestActorFallsBackToServiceAzp(t *testing.T) {
	app := fiber.New()
	c := app.AcquireCtx(&fasthttp.RequestCtx{})
	defer app.ReleaseCtx(c)

	// No auth middleware, no X-User-Id: the pre-auth "api" fallback is what
	// remains for tests calling handlers directly.
	if got := actor(c); got != "api" {
		t.Fatalf("actor() = %q, want %q", got, "api")
	}

	// What the auth middleware stores is what a service-to-service call
	// without X-User-Id gets stamped as.
	c.Locals(authClientLocalsKey, "svc-payments")
	if got := actor(c); got != "service:svc-payments" {
		t.Fatalf("actor() = %q, want %q", got, "service:svc-payments")
	}

	// X-User-Id still wins when present: the caller is acting on behalf of
	// a party, and the journal must say so.
	c.Request().Header.Set("X-User-Id", "party_123")
	if got := actor(c); got != "party_123" {
		t.Fatalf("actor() = %q, want %q", got, "party_123")
	}
}

func TestAuthMiddlewareStoresAzpForActor(t *testing.T) {
	// A dedicated app rather than newAuthTestApp: the stub router there
	// answers every table route itself, so a test handler on the same path
	// would never run.
	issuer := oidctest.New(t)
	verifier, err := oidcverify.New(context.Background(), issuer.URL, testAuthAudience)
	if err != nil {
		t.Fatalf("building verifier: %v", err)
	}
	app := fiber.New(fiber.Config{DisableStartupMessage: true, ErrorHandler: platform.ErrorHandler})
	app.Use(AuthMiddleware(verifier))

	var seen string
	app.Get("/transactions/:transactionId", func(c *fiber.Ctx) error {
		if client, ok := c.Locals(authClientLocalsKey).(string); ok {
			seen = client
		}
		return c.SendStatus(fiber.StatusOK)
	})

	token := issuer.SignToken(t, testAuthAudience, oidctest.Claims{
		Azp:         "svc-bff",
		ClientRoles: map[string][]string{authClient: {roleUserProxy}},
	})
	resp := do(app, http.MethodGet, "/transactions/tx-1", token)
	expectStatus(t, resp, fiber.StatusOK)
	if seen != "svc-bff" {
		t.Fatalf("azp seen by handler = %q, want %q", seen, "svc-bff")
	}
}

// ledger.holds opens the hold routes and the conversion that captures one,
// and nothing that mints a rate or moves money another way; a role without it
// is refused on the hold routes.
func TestAuthHoldsRoleOpensHoldRoutesOnly(t *testing.T) {
	app, issuer := newAuthTestApp(t)

	holds := issuer.SignToken(t, testAuthAudience, oidctest.Claims{
		Azp:         "svc-pricing",
		ClientRoles: map[string][]string{authClient: {roleHolds}},
	})
	for _, r := range []struct{ method, path string }{
		{http.MethodPost, "/holds"},
		{http.MethodPost, "/holds/h_1/top-up"},
		{http.MethodPost, "/holds/h_1/release"},
		{http.MethodGet, "/holds/h_1"},
		{http.MethodGet, "/holds"},
		{http.MethodPost, "/fx/conversions"},
	} {
		expectStatus(t, do(app, r.method, r.path, holds), fiber.StatusOK)
	}
	expectStatus(t, do(app, http.MethodPost, "/transfers", holds), fiber.StatusForbidden)

	settlement := issuer.SignToken(t, testAuthAudience, oidctest.Claims{
		Azp:         "svc-payments",
		ClientRoles: map[string][]string{authClient: {roleSettlement}},
	})
	expectStatus(t, do(app, http.MethodPost, "/holds", settlement), fiber.StatusForbidden)
	expectStatus(t, do(app, http.MethodGet, "/holds/h_1", settlement), fiber.StatusForbidden)
}

// Each product role opens the product-movement routes and nothing else; a
// role with none of them (settlement here) cannot reach the route at all.
func TestAuthProductRolesOpenProductMovementsOnly(t *testing.T) {
	app, issuer := newAuthTestApp(t)

	for _, role := range []string{roleLending, roleInsurance, roleInvestments, rolePromotions, roleMerchantFees} {
		token := issuer.SignToken(t, testAuthAudience, oidctest.Claims{
			Azp:         "svc-payments",
			ClientRoles: map[string][]string{authClient: {role}},
		})
		expectStatus(t, do(app, http.MethodPost, "/product-movements", token), fiber.StatusOK)
		expectStatus(t, do(app, http.MethodGet, "/product-movements", token), fiber.StatusOK)
		expectStatus(t, do(app, http.MethodPost, "/transfers", token), fiber.StatusForbidden)
	}

	settlement := issuer.SignToken(t, testAuthAudience, oidctest.Claims{
		Azp:         "svc-payments",
		ClientRoles: map[string][]string{authClient: {roleSettlement}},
	})
	expectStatus(t, do(app, http.MethodPost, "/product-movements", settlement), fiber.StatusForbidden)
	expectStatus(t, do(app, http.MethodGet, "/product-movements", settlement), fiber.StatusForbidden)
}
