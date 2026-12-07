package api

import (
	"slices"

	"github.com/AllanKariuki/stablecoin-usdx-bridge/core-ledger/internal/ledger"
	"github.com/AllanKariuki/stablecoin-usdx-bridge/shared/go/platform"

	"github.com/gofiber/fiber/v2"
)

// Product movements (see ledger/products.go). Like holds, the customer is
// asserted in X-User-Id by a trusted service; unlike holds, each caller may
// post only the products its role owns.
func (h *Handlers) registerProducts(app *fiber.App) {
	app.Post("/product-movements", h.idempotent, h.postProductMovement)
	app.Get("/product-movements", h.listProductMovements)
}

func callerOwns(c *fiber.Ctx, owner string) bool {
	owners, _ := c.Locals(productOwnersKey).([]string)
	return slices.Contains(owners, owner)
}

func (h *Handlers) postProductMovement(c *fiber.Ctx) error {
	var req struct {
		Product   string               `json:"product"`
		WalletID  string               `json:"wallet_id"`
		Currency  string               `json:"currency"` // wallet-less products only
		Amount    ledger.DecimalAmount `json:"amount"`
		Reference string               `json:"reference"`
	}
	if err := c.BodyParser(&req); err != nil {
		return badRequest(c, "invalid request body")
	}
	owner, ok := ledger.ProductOwner(req.Product)
	if !ok {
		return fail(c, &ledger.PostingError{Code: "UNKNOWN_PRODUCT", Message: "no product " + req.Product})
	}
	if !callerOwns(c, owner) {
		return platform.WriteError(c, fiber.StatusForbidden, "FORBIDDEN", "caller's role may not post "+req.Product)
	}
	key, err := idempotencyKey(c)
	if err != nil {
		return fail(c, err)
	}

	// A wallet product takes its scale from the wallet, so it needs the
	// asserted user; a wallet-less one (LOAN_WRITE_OFF) names the currency.
	user, currency := c.Get("X-User-Id"), req.Currency
	if req.WalletID != "" {
		if user == "" {
			return platform.WriteError(c, fiber.StatusBadRequest, "MISSING_USER", "X-User-Id is required: a product movement acts on one user's wallet")
		}
		w, err := h.repo.Wallet(c.Context(), req.WalletID)
		if err != nil {
			return fail(c, err)
		}
		currency = w.Currency
	}
	if currency == "" {
		if ledger.ProductNeedsWallet(req.Product) {
			return platform.WriteError(c, fiber.StatusBadRequest, "WALLET_REQUIRED", req.Product+" moves a customer's money: wallet_id is required")
		}
		return platform.WriteError(c, fiber.StatusBadRequest, "CURRENCY_REQUIRED", req.Product+" touches no wallet: currency is required")
	}
	amount, err := h.holdAmount(c, currency, req.Amount)
	if err != nil {
		return badRequest(c, err.Error())
	}
	tx, err := h.ledger.PostProductMovement(c.Context(), ledger.ProductMovementRequest{
		Product:        req.Product,
		WalletID:       req.WalletID,
		UserID:         user,
		Currency:       req.Currency,
		Amount:         amount,
		Reference:      req.Reference,
		IdempotencyKey: key,
		InitiatedBy:    actor(c),
	})
	if err != nil {
		return fail(c, err)
	}
	return c.Status(fiber.StatusCreated).JSON(h.renderTransaction(c, tx))
}

// listProductMovements returns one reference's movements, limited to the
// products the caller may post: a lending caller never sees an insurance
// movement that happens to share a reference.
func (h *Handlers) listProductMovements(c *fiber.Ctx) error {
	ref := c.Query("reference")
	if ref == "" {
		return badRequest(c, "reference is required")
	}
	txs, err := h.repo.TransactionsForEntity(c.Context(), ledger.EntityProduct, ref)
	if err != nil {
		return fail(c, err)
	}
	out := make([]fiber.Map, 0, len(txs))
	for i := range txs {
		product, _ := txs[i].Metadata["product"].(string)
		if owner, ok := ledger.ProductOwner(product); ok && callerOwns(c, owner) {
			out = append(out, h.renderTransaction(c, &txs[i]))
		}
	}
	return c.JSON(fiber.Map{"transactions": out})
}
