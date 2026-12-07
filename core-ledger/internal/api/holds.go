package api

import (
	"math/big"
	"time"

	"github.com/AllanKariuki/stablecoin-usdx-bridge/core-ledger/internal/ledger"
	"github.com/AllanKariuki/stablecoin-usdx-bridge/shared/go/platform"

	"github.com/gofiber/fiber/v2"
)

// Fund holds (see ledger/holds.go). Every route is scoped to the user the
// caller asserts in X-User-Id: core-ledger has no user sessions of its own, so
// a service (pricing placing an order's hold) or bff acting for a customer
// says whose funds are involved, and the ledger refuses a wallet or hold that
// is not theirs. The caller is authenticated by role (auth.go); the header is
// an assertion by that trusted caller, not a credential.
func (h *Handlers) registerHolds(app *fiber.App) {
	app.Post("/holds", h.idempotent, h.createHold)
	app.Post("/holds/:holdId/top-up", h.idempotent, h.topUpHold)
	app.Post("/holds/:holdId/release", h.idempotent, h.releaseHold)
	app.Get("/holds/:holdId", h.getHold)
	app.Get("/holds", h.listHolds)
}

// holdUser returns the asserted user, or writes the 400 itself.
func holdUser(c *fiber.Ctx) (string, bool) {
	u := c.Get("X-User-Id")
	if u == "" {
		_ = platform.WriteError(c, fiber.StatusBadRequest, "MISSING_USER", "X-User-Id is required: holds act on one user's funds")
		return "", false
	}
	return u, true
}

func (h *Handlers) renderHold(c *fiber.Ctx, hold *ledger.Hold) fiber.Map {
	var decimals int32
	if cur, err := h.repo.Currency(c.Context(), hold.Currency); err == nil {
		decimals = cur.Decimals
	}
	return fiber.Map{
		"id":                 hold.ID,
		"wallet_id":          hold.WalletID,
		"user_id":            hold.UserID,
		"currency":           hold.Currency,
		"amount":             ledger.FormatDecimal(hold.Amount, decimals),
		"remaining":          ledger.FormatDecimal(hold.Remaining, decimals),
		"status":             hold.Status,
		"purpose":            hold.Purpose,
		"reference":          hold.Reference,
		"created_by_service": hold.CreatedByService,
		"created_at":         hold.CreatedAt.UTC().Format(time.RFC3339),
		"updated_at":         hold.UpdatedAt.UTC().Format(time.RFC3339),
	}
}

// holdAmount parses a wire amount at the held currency's scale; a malformed
// one is the caller's 400, not a 500.
func (h *Handlers) holdAmount(c *fiber.Ctx, currency string, a ledger.DecimalAmount) (*big.Int, error) {
	cur, err := h.repo.Currency(c.Context(), currency)
	if err != nil {
		return nil, err
	}
	return a.In(cur)
}

func (h *Handlers) createHold(c *fiber.Ctx) error {
	var req struct {
		WalletID  string               `json:"wallet_id"`
		Amount    ledger.DecimalAmount `json:"amount"`
		Purpose   string               `json:"purpose"`
		Reference string               `json:"reference"`
	}
	if err := c.BodyParser(&req); err != nil {
		return badRequest(c, "invalid request body")
	}
	user, ok := holdUser(c)
	if !ok {
		return nil
	}
	key, err := idempotencyKey(c)
	if err != nil {
		return fail(c, err)
	}
	w, err := h.repo.Wallet(c.Context(), req.WalletID)
	if err != nil {
		return fail(c, err)
	}
	amount, err := h.holdAmount(c, w.Currency, req.Amount)
	if err != nil {
		return badRequest(c, err.Error())
	}
	hold, err := h.ledger.CreateHold(c.Context(), ledger.CreateHoldRequest{
		WalletID:         req.WalletID,
		UserID:           user,
		Amount:           amount,
		Purpose:          req.Purpose,
		Reference:        req.Reference,
		CreatedByService: actor(c),
		IdempotencyKey:   key,
		InitiatedBy:      actor(c),
	})
	if err != nil {
		return fail(c, err)
	}
	return c.Status(fiber.StatusCreated).JSON(h.renderHold(c, hold))
}

func (h *Handlers) topUpHold(c *fiber.Ctx) error {
	var req struct {
		Amount ledger.DecimalAmount `json:"amount"`
	}
	if err := c.BodyParser(&req); err != nil {
		return badRequest(c, "invalid request body")
	}
	return h.holdAmountOp(c, req.Amount, false)
}

// releaseHold's amount is optional: an empty body (or none) releases
// everything that remains.
func (h *Handlers) releaseHold(c *fiber.Ctx) error {
	var req struct {
		Amount ledger.DecimalAmount `json:"amount"`
	}
	if len(c.Body()) > 0 {
		if err := c.BodyParser(&req); err != nil {
			return badRequest(c, "invalid request body")
		}
	}
	return h.holdAmountOp(c, req.Amount, true)
}

func (h *Handlers) holdAmountOp(c *fiber.Ctx, amount ledger.DecimalAmount, release bool) error {
	user, ok := holdUser(c)
	if !ok {
		return nil
	}
	key, err := idempotencyKey(c)
	if err != nil {
		return fail(c, err)
	}
	hold, err := h.repo.Hold(c.Context(), c.Params("holdId"))
	if err != nil {
		return fail(c, err)
	}
	// An unknown hold and someone else's hold look the same to the caller.
	if hold.UserID != user {
		return platform.WriteError(c, fiber.StatusNotFound, "UNKNOWN_HOLD", "no hold "+hold.ID)
	}
	req := ledger.HoldAmountRequest{HoldID: hold.ID, UserID: user, IdempotencyKey: key, InitiatedBy: actor(c)}
	if amount.Raw != "" {
		if req.Amount, err = h.holdAmount(c, hold.Currency, amount); err != nil {
			return badRequest(c, err.Error())
		}
	}
	if release {
		hold, err = h.ledger.ReleaseHold(c.Context(), req)
	} else {
		hold, err = h.ledger.TopUpHold(c.Context(), req)
	}
	if err != nil {
		return fail(c, err)
	}
	return c.JSON(h.renderHold(c, hold))
}

func (h *Handlers) getHold(c *fiber.Ctx) error {
	user, ok := holdUser(c)
	if !ok {
		return nil
	}
	hold, err := h.repo.Hold(c.Context(), c.Params("holdId"))
	if err != nil {
		return fail(c, err)
	}
	if hold.UserID != user {
		return platform.WriteError(c, fiber.StatusNotFound, "UNKNOWN_HOLD", "no hold "+hold.ID)
	}
	return c.JSON(h.renderHold(c, hold))
}

func (h *Handlers) listHolds(c *fiber.Ctx) error {
	user, ok := holdUser(c)
	if !ok {
		return nil
	}
	holds, err := h.repo.HoldsOf(c.Context(), user, c.Query("wallet_id"), ledger.HoldStatus(c.Query("status")))
	if err != nil {
		return fail(c, err)
	}
	out := make([]fiber.Map, 0, len(holds))
	for i := range holds {
		out = append(out, h.renderHold(c, &holds[i]))
	}
	return c.JSON(fiber.Map{"holds": out})
}
