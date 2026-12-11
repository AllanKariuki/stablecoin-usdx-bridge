package ledger

import (
	"context"
	"math/big"
)

// ---------------------------------------------------------------------------
// Product movements
//
// Loans, insurance and investments each keep their own books in another
// service (payments, pricing) but their money has to land in this ledger. A
// product movement is the one primitive for that: a posting between a
// customer wallet and a named product GL account, or between two product
// accounts. The table below is the whole policy — which accounts a product
// touches and which caller role may post it — so a new product is one row, and
// no caller ever names a raw GL code.
//
// Every movement is stamped EntityProduct / <reference> (a loan id, a policy
// id), so a product's whole history is TransactionsForEntity(EntityProduct,
// reference).
// ---------------------------------------------------------------------------

// Product owners: the calling service surface allowed to post a product. The
// api layer maps each to its Keycloak client role.
const (
	OwnerLending      = "lending"
	OwnerInsurance    = "insurance"
	OwnerInvestments  = "investments"
	OwnerPromotions   = "promotions"
	OwnerMerchantFees = "merchant-fees"
)

// productSpec is one row of the table. debit and credit return the GL code of
// that side's system account for a currency; nil means "the customer wallet".
// Exactly one side is nil for a wallet product, neither for a wallet-less one.
type productSpec struct {
	owner         string
	debit, credit func(ccy string) string
}

// products is deliberately a closed table: an unknown product is refused, not
// guessed at.
//
// LOAN_DISBURSE, INSURANCE_CLAIM_PAYOUT and PROMO_CREDIT create customer
// wallet liability without any trust-bank cash arriving. Treasury must fund the trust account
// (a rebalance or manual journal) to cover it; reconciliation will show the
// shortfall until then.
var products = map[string]productSpec{
	"LOAN_DISBURSE":          {OwnerLending, GLLoansReceivable, nil},
	"LOAN_REPAY_PRINCIPAL":   {OwnerLending, nil, GLLoansReceivable},
	"LOAN_REPAY_INTEREST":    {OwnerLending, nil, GLLoanInterest},
	"LOAN_FEE":               {OwnerLending, nil, GLLoanFees},
	"LOAN_WRITE_OFF":         {OwnerLending, GLLoanLosses, GLLoansReceivable},
	"INSURANCE_PREMIUM":      {OwnerInsurance, nil, GLInsurerPayable},
	"INSURANCE_CLAIM_PAYOUT": {OwnerInsurance, GLInsurerReceivable, nil},
	"INVESTMENT_BUY":         {OwnerInvestments, nil, GLBrokerClearing},
	"INVESTMENT_SELL":        {OwnerInvestments, GLBrokerClearing, nil},
	"PROMO_CREDIT":           {OwnerPromotions, GLPromotions, nil},
	// The merchant pays: the wallet is debited, so it is overdraft-checked
	// (a merchant who withdrew everything is refused, not overdrawn).
	"MERCHANT_FEE": {OwnerMerchantFees, nil, GLMerchantFees},
}

// ProductOwner reports which owner may post a product; ok is false for an
// unknown product.
func ProductOwner(product string) (owner string, ok bool) {
	spec, ok := products[product]
	return spec.owner, ok
}

// ProductNeedsWallet reports whether a known product moves a customer's wallet.
func ProductNeedsWallet(product string) bool {
	spec := products[product]
	return spec.debit == nil || spec.credit == nil
}

type ProductMovementRequest struct {
	Product  string
	WalletID string // required for a wallet product, ignored otherwise
	UserID   string // the asserted owner of WalletID; unused without a wallet
	// Currency is required only for a wallet-less product (LOAN_WRITE_OFF),
	// which has no wallet to take it from.
	Currency       string
	Amount         *big.Int
	Reference      string // the product record's id; becomes the journal entity id
	IdempotencyKey string
	InitiatedBy    string
}

// PostProductMovement posts one product movement. A debit from a wallet is
// overdraft-checked like a transfer; the system product accounts are not, so
// broker clearing may go negative after a sell until the broker settles.
func (s *Service) PostProductMovement(ctx context.Context, req ProductMovementRequest) (*Transaction, error) {
	spec, ok := products[req.Product]
	if !ok {
		return nil, postErr("UNKNOWN_PRODUCT", "no product %q", req.Product)
	}
	if err := requirePositive(req.Amount); err != nil {
		return nil, err
	}
	if req.Reference == "" {
		return nil, postErr("REFERENCE_REQUIRED", "a product movement needs the reference of the record it belongs to")
	}

	var (
		walletAcct *Account
		currency   = req.Currency
	)
	if ProductNeedsWallet(req.Product) {
		if req.WalletID == "" {
			return nil, postErr("WALLET_REQUIRED", "%s moves a customer's money: wallet_id is required", req.Product)
		}
		w, err := s.resolve(ctx, req.WalletID)
		if err != nil {
			return nil, err
		}
		if w.wallet.UserID != req.UserID {
			return nil, postErr("WALLET_OWNER_MISMATCH", "wallet %s does not belong to the asserted user", req.WalletID)
		}
		if w.wallet.Status != WalletActive {
			return nil, postErr("WALLET_NOT_ACTIVE", "wallet %s is %s; only an active wallet can take part in %s", req.WalletID, w.wallet.Status, req.Product)
		}
		walletAcct, currency = w.account, w.currency.Code
	} else if currency == "" {
		return nil, postErr("CURRENCY_REQUIRED", "%s touches no wallet: currency is required", req.Product)
	}

	side := func(gl func(string) string, dir func(string, string, *big.Int, string) Posting) (Posting, error) {
		acct := walletAcct
		if gl != nil {
			var err error
			if acct, err = s.systemAccount(ctx, gl(currency)); err != nil {
				return Posting{}, err
			}
		}
		return dir(acct.ID, currency, req.Amount, req.Product+" "+req.Reference), nil
	}
	dr, err := side(spec.debit, debit)
	if err != nil {
		return nil, err
	}
	cr, err := side(spec.credit, credit)
	if err != nil {
		return nil, err
	}

	post := PostRequest{
		Type:           TxProductMovement,
		IdempotencyKey: req.IdempotencyKey,
		Description:    req.Product + " " + req.Reference,
		EntityType:     EntityProduct,
		EntityID:       req.Reference,
		InitiatedBy:    req.InitiatedBy,
		// The product name is queryable here (the description is only prose);
		// reads of a reference are filtered by it, per owner.
		Metadata: map[string]any{"product": req.Product},
		Postings: []Posting{dr, cr},
	}
	if walletAcct != nil && spec.debit == nil {
		post.NonNegativeAccounts = []string{walletAcct.ID}
	}
	return s.repo.Post(ctx, post)
}
