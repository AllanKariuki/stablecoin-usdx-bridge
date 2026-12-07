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

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
)

// The hold routes end to end: JSON shape, the X-User-Id scoping, an empty-body
// release, and idempotent replay.
func TestHoldRoutes(t *testing.T) {
	h := newHarness(t)
	app := fiber.New(fiber.Config{DisableStartupMessage: true, ErrorHandler: platform.ErrorHandler})
	app.Use(h.authMiddleware(t))
	NewHandlers(h.repo, h.svc, slog.New(slog.NewTextHandler(io.Discard, nil)), nil, nil, nil, "").Register(app)

	if _, err := h.svc.Deposit(h.ctx, ledger.DepositRequest{
		WalletID: h.usd.ID, Amount: big.NewInt(500_00), IdempotencyKey: uuid.NewString(), BankRef: "B",
	}); err != nil {
		t.Fatal(err)
	}

	call := func(method, path, user, idemKey, body string) (int, map[string]any) {
		req, _ := http.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+h.bearer)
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
	createBody := `{"wallet_id":"` + h.usd.ID + `","amount":"100.00","purpose":"ORDER","reference":"` + ref + `"}`
	createKey := uuid.NewString()

	if status, _ := call("POST", "/holds", "", uuid.NewString(), createBody); status != fiber.StatusBadRequest {
		t.Fatalf("no X-User-Id: status = %d, want 400", status)
	}
	status, hold := call("POST", "/holds", h.user, createKey, createBody)
	if status != fiber.StatusCreated || hold["amount"] != "100.00" || hold["remaining"] != "100.00" || hold["status"] != "ACTIVE" {
		t.Fatalf("create: %d %v", status, hold)
	}
	id := hold["id"].(string)

	if status, again := call("POST", "/holds", h.user, createKey, createBody); status != fiber.StatusCreated || again["id"] != id {
		t.Fatalf("replay: %d %v", status, again)
	}
	if status, _ := call("GET", "/holds/"+id, "someone-else", "", ""); status != fiber.StatusNotFound {
		t.Fatalf("other user's hold: status = %d, want 404", status)
	}

	status, topped := call("POST", "/holds/"+id+"/top-up", h.user, uuid.NewString(), `{"amount":"25.50"}`)
	if status != fiber.StatusOK || topped["remaining"] != "125.50" {
		t.Fatalf("top-up: %d %v", status, topped)
	}
	status, released := call("POST", "/holds/"+id+"/release", h.user, uuid.NewString(), "")
	if status != fiber.StatusOK || released["status"] != "RELEASED" || released["remaining"] != "0.00" {
		t.Fatalf("release: %d %v", status, released)
	}

	status, list := call("GET", "/holds?wallet_id="+h.usd.ID+"&status=RELEASED", h.user, "", "")
	holds, _ := list["holds"].([]any)
	if status != fiber.StatusOK || len(holds) == 0 {
		t.Fatalf("list: %d %v", status, list)
	}
}
