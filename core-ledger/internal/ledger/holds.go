package ledger

import (
	"context"
	"errors"
	"math/big"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// ---------------------------------------------------------------------------
// Fund holds
//
// A hold moves money out of the customer's wallet into the per-currency
// "customer funds on hold" liability (GL 2400.<CCY>):
//
//	create / top up:  DR  Customer wallet        amount
//	                  CR  Funds on hold (CCY)    amount
//	release:          DR  Funds on hold (CCY)    amount
//	                  CR  Customer wallet        amount
//
// Because the money really leaves the wallet account, the wallet balance is
// already the spendable balance: no flow needs an "available" figure, a held
// naira cannot be spent twice, and the trial balance stays balanced with no
// special case. The holds row records whose money it is and what it is for;
// it changes in the same database transaction as the postings (PostRequest.
// InTx), so the row and the journal cannot drift apart.
//
// Capturing a hold is not a flow of its own: Convert with a HoldID debits the
// held account instead of the wallet (see flows.go).
// ---------------------------------------------------------------------------

type CreateHoldRequest struct {
	WalletID string
	UserID   string // the asserted owner; must own WalletID
	Amount   *big.Int
	Purpose  string // "ORDER", "GOAL"
	// Reference is the caller's id for what the hold is for (the order id).
	// (Purpose, Reference) is unique: one hold per order.
	Reference        string
	CreatedByService string
	IdempotencyKey   string
	InitiatedBy      string
}

type HoldAmountRequest struct {
	HoldID         string
	UserID         string   // the asserted owner; must own the hold
	Amount         *big.Int // top-up: required. release: nil releases everything remaining
	IdempotencyKey string
	InitiatedBy    string
}

// heldAccount resolves the system account a currency's held funds sit in.
func (s *Service) heldAccount(ctx context.Context, currency string) (*Account, error) {
	return s.systemAccount(ctx, GLHeldFunds(currency))
}

// CreateHold places a new hold on part of a wallet's balance. A replay of the
// same idempotency key returns the original hold.
func (s *Service) CreateHold(ctx context.Context, req CreateHoldRequest) (*Hold, error) {
	if err := requirePositive(req.Amount); err != nil {
		return nil, err
	}
	if req.Purpose == "" || req.Reference == "" {
		return nil, postErr("INVALID_HOLD", "a hold needs a purpose and a reference")
	}
	from, err := s.resolve(ctx, req.WalletID)
	if err != nil {
		return nil, err
	}
	if from.wallet.UserID != req.UserID {
		return nil, postErr("WALLET_OWNER_MISMATCH", "wallet %s does not belong to the asserted user", req.WalletID)
	}
	if from.wallet.Status != WalletActive {
		return nil, postErr("WALLET_NOT_ACTIVE", "wallet %s is %s; only an active wallet can place a hold", req.WalletID, from.wallet.Status)
	}
	held, err := s.heldAccount(ctx, from.currency.Code)
	if err != nil {
		return nil, err
	}

	hold := &Hold{
		ID:               uuid.New().String(),
		WalletID:         from.wallet.ID,
		UserID:           from.wallet.UserID,
		Currency:         from.currency.Code,
		Amount:           new(big.Int).Set(req.Amount),
		Remaining:        new(big.Int).Set(req.Amount),
		Status:           HoldActive,
		Purpose:          req.Purpose,
		Reference:        req.Reference,
		CreatedByService: req.CreatedByService,
	}
	tx, err := s.repo.Post(ctx, PostRequest{
		Type:                TxFundsHold,
		IdempotencyKey:      req.IdempotencyKey,
		Description:         "Hold for " + req.Purpose + " " + req.Reference,
		EntityType:          EntityHold,
		EntityID:            hold.ID,
		InitiatedBy:         req.InitiatedBy,
		NonNegativeAccounts: []string{from.account.ID},
		Postings: []Posting{
			debit(from.account.ID, from.currency.Code, req.Amount, "Funds placed on hold"),
			credit(held.ID, from.currency.Code, req.Amount, "Held for "+req.Purpose+" "+req.Reference),
		},
		InTx: func(db *gorm.DB) error {
			// Checked explicitly rather than left to the unique index: a
			// violation inside Post is read as an idempotency-key race and
			// would surface as a 404 for a hold that does exist.
			var n int64
			if err := db.Model(&Hold{}).Where("purpose = ? AND reference = ?", hold.Purpose, hold.Reference).Count(&n).Error; err != nil {
				return err
			}
			if n > 0 {
				return postErr("HOLD_EXISTS", "a %s hold for %s already exists", hold.Purpose, hold.Reference)
			}
			return db.Create(hold).Error
		},
	})
	if err != nil {
		return nil, err
	}
	// Not `hold`: on a replay the original transaction's hold id is the answer.
	return s.repo.Hold(ctx, tx.EntityID)
}

// TopUpHold adds funds from the wallet to an ACTIVE hold (a savings goal
// takes money over time).
func (s *Service) TopUpHold(ctx context.Context, req HoldAmountRequest) (*Hold, error) {
	if err := requirePositive(req.Amount); err != nil {
		return nil, err
	}
	h, err := s.ownedHold(ctx, req.HoldID, req.UserID)
	if err != nil {
		return nil, err
	}
	from, err := s.resolve(ctx, h.WalletID)
	if err != nil {
		return nil, err
	}
	if from.wallet.Status != WalletActive {
		return nil, postErr("WALLET_NOT_ACTIVE", "wallet %s is %s; only an active wallet can fund a hold", h.WalletID, from.wallet.Status)
	}
	held, err := s.heldAccount(ctx, h.Currency)
	if err != nil {
		return nil, err
	}

	_, err = s.repo.Post(ctx, PostRequest{
		Type:                TxFundsHold,
		IdempotencyKey:      req.IdempotencyKey,
		Description:         "Top-up of hold " + h.ID,
		EntityType:          EntityHold,
		EntityID:            h.ID,
		InitiatedBy:         req.InitiatedBy,
		NonNegativeAccounts: []string{from.account.ID},
		Postings: []Posting{
			debit(from.account.ID, h.Currency, req.Amount, "Funds added to hold"),
			credit(held.ID, h.Currency, req.Amount, "Held for "+h.Purpose+" "+h.Reference),
		},
		InTx: func(db *gorm.DB) error {
			cur, err := lockHold(db, h.ID)
			if err != nil {
				return err
			}
			if cur.Status != HoldActive {
				return postErr("HOLD_NOT_ACTIVE", "hold %s is %s", cur.ID, cur.Status)
			}
			return db.Model(&Hold{}).Where("id = ?", cur.ID).Updates(map[string]any{
				"amount":     new(big.Int).Add(cur.Amount, req.Amount).String(),
				"remaining":  new(big.Int).Add(cur.Remaining, req.Amount).String(),
				"updated_at": time.Now().UTC(),
			}).Error
		},
	})
	if err != nil {
		return nil, err
	}
	return s.repo.Hold(ctx, h.ID)
}

// ReleaseHold returns held funds to the wallet: req.Amount of them, or all
// that remains when it is nil. The hold becomes RELEASED once nothing is left.
func (s *Service) ReleaseHold(ctx context.Context, req HoldAmountRequest) (*Hold, error) {
	if req.Amount != nil {
		if err := requirePositive(req.Amount); err != nil {
			return nil, err
		}
	}
	h, err := s.ownedHold(ctx, req.HoldID, req.UserID)
	if err != nil {
		return nil, err
	}
	// The amount to post has to be known before the transaction opens, so
	// "release everything" is resolved from this read and re-verified under
	// the row lock below; if the hold moved in between, the caller is told
	// rather than a stale figure being posted.
	amount := req.Amount
	if amount == nil {
		amount = new(big.Int).Set(h.Remaining)
	}
	if amount.Sign() <= 0 {
		return nil, postErr("HOLD_NOT_ACTIVE", "hold %s is %s, nothing to release", h.ID, h.Status)
	}
	// Refused here as well as under the lock below: the held account is
	// shared by every hold in the currency, so its own overdraft check could
	// otherwise fire first and name the wrong problem.
	if amount.Cmp(h.Remaining) > 0 {
		return nil, postErr("HOLD_INSUFFICIENT", "hold %s has %s remaining, release asked for %s", h.ID, h.Remaining, amount)
	}
	to, err := s.resolve(ctx, h.WalletID)
	if err != nil {
		return nil, err
	}
	held, err := s.heldAccount(ctx, h.Currency)
	if err != nil {
		return nil, err
	}

	_, err = s.repo.Post(ctx, PostRequest{
		Type:                TxFundsRelease,
		IdempotencyKey:      req.IdempotencyKey,
		Description:         "Release of hold " + h.ID,
		EntityType:          EntityHold,
		EntityID:            h.ID,
		InitiatedBy:         req.InitiatedBy,
		NonNegativeAccounts: []string{held.ID},
		Postings: []Posting{
			debit(held.ID, h.Currency, amount, "Held for "+h.Purpose+" "+h.Reference),
			credit(to.account.ID, h.Currency, amount, "Funds released from hold"),
		},
		InTx: func(db *gorm.DB) error {
			cur, err := lockHold(db, h.ID)
			if err != nil {
				return err
			}
			if cur.Status != HoldActive {
				return postErr("HOLD_NOT_ACTIVE", "hold %s is %s", cur.ID, cur.Status)
			}
			cmp := cur.Remaining.Cmp(amount)
			if cmp < 0 || (req.Amount == nil && cmp != 0) {
				return postErr("HOLD_INSUFFICIENT", "hold %s has %s remaining, release asked for %s",
					cur.ID, cur.Remaining, amount)
			}
			left := new(big.Int).Sub(cur.Remaining, amount)
			status := HoldActive
			if left.Sign() == 0 {
				status = HoldReleased
			}
			return db.Model(&Hold{}).Where("id = ?", cur.ID).Updates(map[string]any{
				"remaining":  left.String(),
				"status":     status,
				"updated_at": time.Now().UTC(),
			}).Error
		},
	})
	if err != nil {
		return nil, err
	}
	return s.repo.Hold(ctx, h.ID)
}

// checkCapturable is the capture rule: the hold is ACTIVE and holds exactly
// the amount being converted. Partial capture is deliberately not supported —
// the remainder would need its own release, and an order fills or it doesn't.
func checkCapturable(h *Hold, amount *big.Int) error {
	if h.Status != HoldActive {
		return postErr("HOLD_NOT_ACTIVE", "hold %s is %s and cannot be captured", h.ID, h.Status)
	}
	if h.Remaining.Cmp(amount) != 0 {
		return postErr("HOLD_AMOUNT_MISMATCH", "hold %s holds %s; a capture must convert exactly that", h.ID, h.Remaining)
	}
	return nil
}

// captureHoldInTx is Convert's InTx hook for a hold-funded conversion: the
// same rule as checkCapturable, re-run under the row lock, then the hold is
// closed. Convert also runs the check on its earlier read so a spent hold
// is named as such instead of tripping the shared held account's overdraft
// check first.
func captureHoldInTx(holdID string, amount *big.Int) func(*gorm.DB) error {
	return func(db *gorm.DB) error {
		cur, err := lockHold(db, holdID)
		if err != nil {
			return err
		}
		if err := checkCapturable(cur, amount); err != nil {
			return err
		}
		return db.Model(&Hold{}).Where("id = ?", cur.ID).Updates(map[string]any{
			"remaining":  "0",
			"status":     HoldCaptured,
			"updated_at": time.Now().UTC(),
		}).Error
	}
}

// lockHold reads a hold FOR UPDATE inside the posting transaction.
func lockHold(db *gorm.DB, id string) (*Hold, error) {
	var h Hold
	if err := db.Clauses(clause.Locking{Strength: "UPDATE"}).First(&h, "id = ?", id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, postErr("UNKNOWN_HOLD", "no hold %s", id)
		}
		return nil, err
	}
	return &h, nil
}

// ownedHold is Hold plus the ownership rule: a hold belonging to someone else
// is reported as not found, so its existence is not disclosed.
func (s *Service) ownedHold(ctx context.Context, id, userID string) (*Hold, error) {
	h, err := s.repo.Hold(ctx, id)
	if err != nil {
		return nil, err
	}
	if h.UserID != userID {
		return nil, postErr("UNKNOWN_HOLD", "no hold %s", id)
	}
	return h, nil
}

func (r *Repository) Hold(ctx context.Context, id string) (*Hold, error) {
	var h Hold
	if err := r.db.WithContext(ctx).First(&h, "id = ?", id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, postErr("UNKNOWN_HOLD", "no hold %s", id)
		}
		return nil, err
	}
	return &h, nil
}

// HoldsOf lists a user's holds, newest first, optionally narrowed to one
// wallet and/or status.
func (r *Repository) HoldsOf(ctx context.Context, userID, walletID string, status HoldStatus) ([]Hold, error) {
	q := r.db.WithContext(ctx).Where("user_id = ?", userID)
	if walletID != "" {
		q = q.Where("wallet_id = ?", walletID)
	}
	if status != "" {
		q = q.Where("status = ?", status)
	}
	var out []Hold
	err := q.Order("created_at DESC, id").Limit(200).Find(&out).Error
	return out, err
}
