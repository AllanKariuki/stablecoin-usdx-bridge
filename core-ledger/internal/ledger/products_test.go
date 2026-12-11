package ledger

import (
	"context"
	"testing"
	"time"
)

func productPost(svc *Service, ctx context.Context, product string, w *Wallet, cents int64, ref, idem string) (*Transaction, error) {
	req := ProductMovementRequest{Product: product, Currency: "USD", Amount: n(cents), Reference: ref, IdempotencyKey: idem}
	if w != nil && product != "LOAN_WRITE_OFF" {
		req.WalletID, req.UserID = w.ID, w.UserID
	}
	return svc.PostProductMovement(ctx, req)
}

// legs maps account id -> direction for a transaction's two lines.
func legs(tx *Transaction) map[string]Direction {
	m := map[string]Direction{}
	for _, e := range tx.Entries {
		m[e.AccountID] = e.Direction
	}
	return m
}

func TestIntegrationProductMovementsPostTheRightAccounts(t *testing.T) {
	repo, svc, ctx := testRepo(t)
	w := fundedWallet(t, repo, svc, ctx, uniqueUser(t), 1_000_00)
	gl := func(code string) string {
		a, err := repo.AccountByGLCode(ctx, code)
		if err != nil {
			t.Fatal(err)
		}
		return a.ID
	}

	// product -> (debit account, credit account) for a USD wallet.
	cases := []struct {
		product, debit, credit string
	}{
		{"LOAN_DISBURSE", gl(GLLoansReceivable("USD")), w.AccountID},
		{"LOAN_REPAY_PRINCIPAL", w.AccountID, gl(GLLoansReceivable("USD"))},
		{"LOAN_REPAY_INTEREST", w.AccountID, gl(GLLoanInterest("USD"))},
		{"LOAN_FEE", w.AccountID, gl(GLLoanFees("USD"))},
		{"INSURANCE_PREMIUM", w.AccountID, gl(GLInsurerPayable("USD"))},
		{"INSURANCE_CLAIM_PAYOUT", gl(GLInsurerReceivable("USD")), w.AccountID},
		{"INVESTMENT_BUY", w.AccountID, gl(GLBrokerClearing("USD"))},
		{"INVESTMENT_SELL", gl(GLBrokerClearing("USD")), w.AccountID},
		{"LOAN_WRITE_OFF", gl(GLLoanLosses("USD")), gl(GLLoansReceivable("USD"))},
		{"PROMO_CREDIT", gl(GLPromotions("USD")), w.AccountID},
		{"MERCHANT_FEE", w.AccountID, gl(GLMerchantFees("USD"))},
	}
	for _, c := range cases {
		ref := key(t, c.product)
		tx, err := productPost(svc, ctx, c.product, w, 10_00, ref, key(t, "k-"+c.product))
		if err != nil {
			t.Fatalf("%s: %v", c.product, err)
		}
		got := legs(tx)
		if tx.Type != TxProductMovement || tx.EntityType != EntityProduct || tx.EntityID != ref ||
			got[c.debit] != DirDebit || got[c.credit] != DirCredit {
			t.Fatalf("%s: tx = %+v legs = %v", c.product, tx, got)
		}
	}

	_, err := productPost(svc, ctx, "NOPE", w, 1_00, "r", key(t, "nope"))
	wantPostingCode(t, err, "UNKNOWN_PRODUCT")
	_, err = svc.PostProductMovement(ctx, ProductMovementRequest{Product: "LOAN_FEE", Amount: n(1), Reference: "r", IdempotencyKey: key(t, "nw")})
	wantPostingCode(t, err, "WALLET_REQUIRED")
	_, err = svc.PostProductMovement(ctx, ProductMovementRequest{Product: "LOAN_FEE", WalletID: w.ID, UserID: "someone-else", Amount: n(1), Reference: "r", IdempotencyKey: key(t, "own")})
	wantPostingCode(t, err, "WALLET_OWNER_MISMATCH")
	if err := repo.SetWalletStatus(ctx, w.ID, WalletFrozen, "test"); err != nil {
		t.Fatal(err)
	}
	_, err = productPost(svc, ctx, "LOAN_FEE", w, 1, "r", key(t, "frozen"))
	wantPostingCode(t, err, "WALLET_NOT_ACTIVE")
}

func TestIntegrationProductMovementDebitsAreOverdraftChecked(t *testing.T) {
	repo, svc, ctx := testRepo(t)
	w := fundedWallet(t, repo, svc, ctx, uniqueUser(t), 100_00)
	_, err := productPost(svc, ctx, "LOAN_REPAY_PRINCIPAL", w, 100_01, "loan-x", key(t, "over"))
	wantPostingCode(t, err, "INSUFFICIENT_FUNDS")
	// A merchant who already withdrew everything cannot be charged below zero.
	_, err = productPost(svc, ctx, "MERCHANT_FEE", w, 100_01, "pi_x", key(t, "fee-over"))
	wantPostingCode(t, err, "INSUFFICIENT_FUNDS")
	balanceOf(t, repo, ctx, w.AccountID, "10000")
}

// A sell debits broker clearing, which holds nothing until a buy funds it; the
// system account is allowed to go negative.
func TestIntegrationInvestmentSellTakesBrokerClearingNegative(t *testing.T) {
	repo, svc, ctx := testRepo(t)
	w, err := repo.EnsureWallet(ctx, uniqueUser(t), "USD", "", "", "", "test")
	if err != nil {
		t.Fatal(err)
	}
	clearing, _ := repo.AccountByGLCode(ctx, GLBrokerClearing("USD"))
	before, _ := repo.Balance(ctx, clearing.ID)
	if _, err := productPost(svc, ctx, "INVESTMENT_SELL", w, 5_00, key(t, "ord"), key(t, "sell")); err != nil {
		t.Fatal(err)
	}
	after, _ := repo.Balance(ctx, clearing.ID)
	// A liability's balance falls on a debit; whatever it was, it dropped by 500.
	if d := before.Int64() - after.Int64(); d != 5_00 {
		t.Fatalf("broker clearing moved by %d, want 500", d)
	}
	balanceOf(t, repo, ctx, w.AccountID, "500")
}

func TestIntegrationLoanLifecycleKeepsTheTrialBalanceBalanced(t *testing.T) {
	repo, svc, ctx := testRepo(t)
	w := fundedWallet(t, repo, svc, ctx, uniqueUser(t), 50_00)
	loan := key(t, "loan")
	steps := []struct {
		product string
		cents   int64
	}{
		{"LOAN_DISBURSE", 1_000_00},
		{"LOAN_REPAY_PRINCIPAL", 400_00},
		{"LOAN_REPAY_INTEREST", 20_00},
		{"LOAN_FEE", 5_00},
		{"LOAN_WRITE_OFF", 600_00},
	}
	for _, s := range steps {
		if _, err := productPost(svc, ctx, s.product, w, s.cents, loan, key(t, s.product)); err != nil {
			t.Fatalf("%s: %v", s.product, err)
		}
	}
	// 50 + 1000 - 400 - 20 - 5
	balanceOf(t, repo, ctx, w.AccountID, "62500")

	txs, err := repo.TransactionsForEntity(ctx, EntityProduct, loan)
	if err != nil || len(txs) != len(steps) {
		t.Fatalf("loan history = %d, err %v", len(txs), err)
	}
	assertLedgerHealthy(t, repo, ctx)
	tb, err := repo.TrialBalance(ctx, "USD", time.Time{})
	if err != nil || !tb.Balanced {
		t.Fatalf("USD trial balance out: %+v %v", tb, err)
	}
}

func TestIntegrationProductMovementReplayReturnsTheSameTransaction(t *testing.T) {
	repo, svc, ctx := testRepo(t)
	w := fundedWallet(t, repo, svc, ctx, uniqueUser(t), 100_00)
	idem, ref := key(t, "k"), key(t, "ref")
	first, err := productPost(svc, ctx, "LOAN_FEE", w, 10_00, ref, idem)
	if err != nil {
		t.Fatal(err)
	}
	again, err := productPost(svc, ctx, "LOAN_FEE", w, 10_00, ref, idem)
	if err != nil || again.ID != first.ID {
		t.Fatalf("replay = %v, %v; want tx %s", again, err, first.ID)
	}
	balanceOf(t, repo, ctx, w.AccountID, "9000")
}
