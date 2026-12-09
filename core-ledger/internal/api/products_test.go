package api

import (
	"encoding/json"
	"io"
	"log/slog"
	"math/big"
	"net/http"
	"strings"
	"testing"

	"github.com/AllanKariuki/stablecoin-usdx-bridge/core-ledger/internal/ledger"
	"github.com/AllanKariuki/stablecoin-usdx-bridge/shared/go/platform"
	"github.com/AllanKariuki/stablecoin-usdx-bridge/shared/go/platform/oidcverify/oidctest"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
)

// The product-movement routes end to end: the handler-level role check (a
// lending token gets 403 on an insurance product even though the route
// admits it), error codes, replay, and the role-scoped read.
func TestProductMovementRoutes(t *testing.T) {
	h := newHarness(t)
	app := fiber.New(fiber.Config{DisableStartupMessage: true, ErrorHandler: platform.ErrorHandler})
	app.Use(h.authMiddleware(t))
	NewHandlers(h.repo, h.svc, slog.New(slog.NewTextHandler(io.Discard, nil)), nil, nil, nil, "").Register(app)

	if _, err := h.svc.Deposit(h.ctx, ledger.DepositRequest{
		WalletID: h.usd.ID, Amount: big.NewInt(500_00), IdempotencyKey: uuid.NewString(), BankRef: "B",
	}); err != nil {
		t.Fatal(err)
	}
	bearer := func(role string) string {
		return h.issuer.SignToken(t, testAuthAudience, oidctest.Claims{
			Azp: "svc-test", ClientRoles: map[string][]string{authClient: {role}},
		})
	}
	lending, investments, promotions, merchantFees := bearer(roleLending), bearer(roleInvestments), bearer(rolePromotions), bearer(roleMerchantFees)

	call := func(token, method, path, user, idemKey, body string) (int, map[string]any) {
		req, _ := http.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+token)
		if user != "" {
			req.Header.Set("X-User-Id", user)
		}
		if idemKey != "" {
			req.Header.Set("Idempotency-Key", idemKey)
		}
		resp, err := app.Test(req, 10_000)
		if err != nil {
			t.Fatal(err)
		}
		var out map[string]any
		_ = json.NewDecoder(resp.Body).Decode(&out)
		return resp.StatusCode, out
	}

	ref := uuid.NewString()
	disburse := `{"product":"LOAN_DISBURSE","wallet_id":"` + h.usd.ID + `","amount":"200.00","reference":"` + ref + `"}`
	idem := uuid.NewString()

	status, tx := call(lending, "POST", "/product-movements", h.user, idem, disburse)
	if status != fiber.StatusCreated || tx["type"] != "PRODUCT_MOVEMENT" {
		t.Fatalf("disburse: %d %v", status, tx)
	}
	if status, again := call(lending, "POST", "/product-movements", h.user, idem, disburse); status != fiber.StatusCreated || again["id"] != tx["id"] {
		t.Fatalf("replay: %d %v", status, again)
	}

	// Role scoping: the route admits lending, the handler refuses the product.
	premium := `{"product":"INSURANCE_PREMIUM","wallet_id":"` + h.usd.ID + `","amount":"1.00","reference":"p1"}`
	if status, _ := call(lending, "POST", "/product-movements", h.user, uuid.NewString(), premium); status != fiber.StatusForbidden {
		t.Fatalf("lending posting insurance: %d, want 403", status)
	}
	if status, _ := call(investments, "POST", "/product-movements", h.user, uuid.NewString(), disburse); status != fiber.StatusForbidden {
		t.Fatalf("investments posting a loan product: %d, want 403", status)
	}

	// Only ledger.promotions may post PROMO_CREDIT, and it may post nothing else.
	promo := `{"product":"PROMO_CREDIT","wallet_id":"` + h.usd.ID + `","amount":"1.00","reference":"promise:i1"}`
	for _, token := range []string{lending, investments} {
		if status, _ := call(token, "POST", "/product-movements", h.user, uuid.NewString(), promo); status != fiber.StatusForbidden {
			t.Fatalf("non-promotions role posting PROMO_CREDIT: %d, want 403", status)
		}
	}
	if status, out := call(promotions, "POST", "/product-movements", h.user, uuid.NewString(), promo); status != fiber.StatusCreated {
		t.Fatalf("promotions posting PROMO_CREDIT: %d %v", status, out)
	}
	if status, _ := call(promotions, "POST", "/product-movements", h.user, uuid.NewString(), disburse); status != fiber.StatusForbidden {
		t.Fatalf("promotions posting a loan product: %d, want 403", status)
	}

	// Only ledger.merchant-fees may post MERCHANT_FEE, and it may post nothing else.
	fee := `{"product":"MERCHANT_FEE","wallet_id":"` + h.usd.ID + `","amount":"1.00","reference":"pi_1"}`
	for _, token := range []string{lending, promotions} {
		if status, _ := call(token, "POST", "/product-movements", h.user, uuid.NewString(), fee); status != fiber.StatusForbidden {
			t.Fatalf("non-merchant-fees role posting MERCHANT_FEE: %d, want 403", status)
		}
	}
	if status, out := call(merchantFees, "POST", "/product-movements", h.user, uuid.NewString(), fee); status != fiber.StatusCreated {
		t.Fatalf("merchant-fees posting MERCHANT_FEE: %d %v", status, out)
	}
	if status, _ := call(merchantFees, "POST", "/product-movements", h.user, uuid.NewString(), disburse); status != fiber.StatusForbidden {
		t.Fatalf("merchant-fees posting a loan product: %d, want 403", status)
	}

	for _, c := range []struct {
		body, user, code string
		status           int
	}{
		{`{"product":"NOPE","amount":"1.00","reference":"r"}`, h.user, "UNKNOWN_PRODUCT", 400},
		{`{"product":"LOAN_FEE","amount":"1.00","reference":"r"}`, h.user, "WALLET_REQUIRED", 400},
		{`{"product":"LOAN_FEE","wallet_id":"` + h.usd.ID + `","amount":"1.00","reference":"r"}`, "", "MISSING_USER", 400},
		{`{"product":"LOAN_FEE","wallet_id":"` + h.usd.ID + `","amount":"1.00","reference":"r"}`, "someone-else", "WALLET_OWNER_MISMATCH", 400},
		{`{"product":"LOAN_REPAY_PRINCIPAL","wallet_id":"` + h.usd.ID + `","amount":"99999.00","reference":"r"}`, h.user, "INSUFFICIENT_FUNDS", 409},
	} {
		status, out := call(lending, "POST", "/product-movements", c.user, uuid.NewString(), c.body)
		if status != c.status || out["code"] != c.code {
			t.Fatalf("%s: %d %v", c.code, status, out)
		}
	}

	// Wallet-less write-off: no X-User-Id, currency named instead.
	writeOff := `{"product":"LOAN_WRITE_OFF","currency":"USD","amount":"50.00","reference":"` + ref + `"}`
	if status, out := call(lending, "POST", "/product-movements", "", uuid.NewString(), writeOff); status != fiber.StatusCreated {
		t.Fatalf("write-off: %d %v", status, out)
	}

	status, list := call(lending, "GET", "/product-movements?reference="+ref, "", "", "")
	if txs, _ := list["transactions"].([]any); status != fiber.StatusOK || len(txs) != 2 {
		t.Fatalf("lending list: %d %v", status, list)
	}
	if _, list := call(investments, "GET", "/product-movements?reference="+ref, "", "", ""); len(list["transactions"].([]any)) != 0 {
		t.Fatalf("investments saw a loan's movements: %v", list)
	}
}
