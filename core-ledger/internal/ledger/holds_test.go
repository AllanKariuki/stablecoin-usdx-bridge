package ledger

import (
	"context"
	"testing"
	"time"
)

// fundedWallet is a USD wallet holding `cents`.
func fundedWallet(t *testing.T, repo *Repository, svc *Service, ctx context.Context, user string, cents int64) *Wallet {
	t.Helper()
	w, err := repo.EnsureWallet(ctx, user, "USD", "", "", "", "test")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Deposit(ctx, DepositRequest{WalletID: w.ID, Amount: n(cents), IdempotencyKey: key(t, "dep"), BankRef: "B"}); err != nil {
		t.Fatal(err)
	}
	return w
}

func newHold(t *testing.T, svc *Service, ctx context.Context, w *Wallet, cents int64) *Hold {
	t.Helper()
	h, err := svc.CreateHold(ctx, CreateHoldRequest{
		WalletID: w.ID, UserID: w.UserID, Amount: n(cents), Purpose: "ORDER",
		Reference: key(t, "ref"), CreatedByService: "test", IdempotencyKey: key(t, "hold"),
	})
	if err != nil {
		t.Fatalf("CreateHold: %v", err)
	}
	return h
}

func wantPostingCode(t *testing.T, err error, code string) {
	t.Helper()
	pe, ok := err.(*PostingError)
	if !ok || pe.Code != code {
		t.Fatalf("error = %v, want code %s", err, code)
	}
}

func TestIntegrationHoldLifecycle(t *testing.T) {
	repo, svc, ctx := testRepo(t)
	w := fundedWallet(t, repo, svc, ctx, uniqueUser(t), 1_000_00)
	held, err := repo.AccountByGLCode(ctx, GLHeldFunds("USD"))
	if err != nil {
		t.Fatal(err)
	}
	heldBefore, err := repo.Balance(ctx, held.ID)
	if err != nil {
		t.Fatal(err)
	}

	createKey := key(t, "hold-create")
	h, err := svc.CreateHold(ctx, CreateHoldRequest{
		WalletID: w.ID, UserID: w.UserID, Amount: n(400_00), Purpose: "ORDER",
		Reference: key(t, "ref"), CreatedByService: "test", IdempotencyKey: createKey,
	})
	if err != nil {
		t.Fatalf("CreateHold: %v", err)
	}
	if h.Status != HoldActive || h.Remaining.Int64() != 400_00 {
		t.Fatalf("hold = %+v", h)
	}
	balanceOf(t, repo, ctx, w.AccountID, "60000")
	heldNow, _ := repo.Balance(ctx, held.ID)
	if d := heldNow.Int64() - heldBefore.Int64(); d != 400_00 {
		t.Fatalf("held account moved by %d, want 40000", d)
	}

	// The same reference cannot be held twice.
	_, err = svc.CreateHold(ctx, CreateHoldRequest{
		WalletID: w.ID, UserID: w.UserID, Amount: n(1_00), Purpose: h.Purpose,
		Reference: h.Reference, IdempotencyKey: key(t, "dup"),
	})
	wantPostingCode(t, err, "HOLD_EXISTS")

	// Replaying the create key returns the same hold, no second posting.
	again, err := svc.CreateHold(ctx, CreateHoldRequest{
		WalletID: w.ID, UserID: w.UserID, Amount: n(400_00), Purpose: h.Purpose,
		Reference: h.Reference, IdempotencyKey: createKey,
	})
	if err != nil || again.ID != h.ID {
		t.Fatalf("replay: %v %+v", err, again)
	}
	balanceOf(t, repo, ctx, w.AccountID, "60000")

	// Top-up draws more from the wallet.
	h, err = svc.TopUpHold(ctx, HoldAmountRequest{HoldID: h.ID, UserID: w.UserID, Amount: n(100_00), IdempotencyKey: key(t, "top")})
	if err != nil {
		t.Fatal(err)
	}
	if h.Amount.Int64() != 500_00 || h.Remaining.Int64() != 500_00 {
		t.Fatalf("after top-up: %+v", h)
	}
	balanceOf(t, repo, ctx, w.AccountID, "50000")

	// Partial release, then an over-release, then release-all.
	h, err = svc.ReleaseHold(ctx, HoldAmountRequest{HoldID: h.ID, UserID: w.UserID, Amount: n(200_00), IdempotencyKey: key(t, "rel1")})
	if err != nil || h.Status != HoldActive || h.Remaining.Int64() != 300_00 {
		t.Fatalf("partial release: %v %+v", err, h)
	}
	_, err = svc.ReleaseHold(ctx, HoldAmountRequest{HoldID: h.ID, UserID: w.UserID, Amount: n(300_01), IdempotencyKey: key(t, "rel2")})
	wantPostingCode(t, err, "HOLD_INSUFFICIENT")
	h, err = svc.ReleaseHold(ctx, HoldAmountRequest{HoldID: h.ID, UserID: w.UserID, IdempotencyKey: key(t, "rel3")})
	if err != nil || h.Status != HoldReleased || h.Remaining.Sign() != 0 {
		t.Fatalf("full release: %v %+v", err, h)
	}
	balanceOf(t, repo, ctx, w.AccountID, "100000")

	// A closed hold takes no more money.
	_, err = svc.TopUpHold(ctx, HoldAmountRequest{HoldID: h.ID, UserID: w.UserID, Amount: n(1_00), IdempotencyKey: key(t, "top2")})
	wantPostingCode(t, err, "HOLD_NOT_ACTIVE")

	// The whole lifecycle is one entity in the journal.
	txs, err := repo.TransactionsForEntity(ctx, EntityHold, h.ID)
	if err != nil || len(txs) != 4 { // create, top-up, two releases
		t.Fatalf("hold transactions = %d, err %v", len(txs), err)
	}

	assertLedgerHealthy(t, repo, ctx)
	tb, err := repo.TrialBalance(ctx, "USD", time.Time{})
	if err != nil || !tb.Balanced {
		t.Fatalf("USD trial balance out: %+v %v", tb, err)
	}
}

func TestIntegrationHoldRefusals(t *testing.T) {
	repo, svc, ctx := testRepo(t)
	w := fundedWallet(t, repo, svc, ctx, uniqueUser(t), 100_00)

	_, err := svc.CreateHold(ctx, CreateHoldRequest{
		WalletID: w.ID, UserID: w.UserID, Amount: n(100_01), Purpose: "ORDER", Reference: key(t, "r"), IdempotencyKey: key(t, "k"),
	})
	wantPostingCode(t, err, "INSUFFICIENT_FUNDS")
	balanceOf(t, repo, ctx, w.AccountID, "10000")

	_, err = svc.CreateHold(ctx, CreateHoldRequest{
		WalletID: w.ID, UserID: "someone-else", Amount: n(1_00), Purpose: "ORDER", Reference: key(t, "r2"), IdempotencyKey: key(t, "k2"),
	})
	wantPostingCode(t, err, "WALLET_OWNER_MISMATCH")

	h := newHold(t, svc, ctx, w, 10_00)
	_, err = svc.TopUpHold(ctx, HoldAmountRequest{HoldID: h.ID, UserID: "someone-else", Amount: n(1_00), IdempotencyKey: key(t, "k3")})
	wantPostingCode(t, err, "UNKNOWN_HOLD")

	if err := repo.SetWalletStatus(ctx, w.ID, WalletFrozen, "test"); err != nil {
		t.Fatal(err)
	}
	_, err = svc.TopUpHold(ctx, HoldAmountRequest{HoldID: h.ID, UserID: w.UserID, Amount: n(1_00), IdempotencyKey: key(t, "k4")})
	wantPostingCode(t, err, "WALLET_NOT_ACTIVE")
}

func TestIntegrationConvertCapturesHold(t *testing.T) {
	repo, svc, ctx := testRepo(t)
	user := uniqueUser(t)
	usd := fundedWallet(t, repo, svc, ctx, user, 1_000_00)
	kes, err := repo.EnsureWallet(ctx, user, "KES", "", "", "", "test")
	if err != nil {
		t.Fatal(err)
	}
	rate, _ := ParseRate("130")
	quote := func() *FxQuote {
		q := &FxQuote{BaseCcy: "USD", QuoteCcy: "KES", Rate: rate, SpreadBps: 0, Source: "test", ExpiresAt: time.Now().Add(time.Hour)}
		if err := repo.SaveQuote(ctx, q); err != nil {
			t.Fatal(err)
		}
		return q
	}

	h := newHold(t, svc, ctx, usd, 400_00)
	balanceOf(t, repo, ctx, usd.AccountID, "60000")

	// Capture must convert exactly what is held.
	_, err = svc.Convert(ctx, ConvertRequest{
		FromWalletID: usd.ID, ToWalletID: kes.ID, Amount: n(300_00), QuoteID: quote().ID,
		HoldID: h.ID, IdempotencyKey: key(t, "fx-short"),
	})
	wantPostingCode(t, err, "HOLD_AMOUNT_MISMATCH")

	// A hold on another wallet cannot fund this conversion.
	other := fundedWallet(t, repo, svc, ctx, uniqueUser(t), 500_00)
	oh := newHold(t, svc, ctx, other, 100_00)
	_, err = svc.Convert(ctx, ConvertRequest{
		FromWalletID: usd.ID, ToWalletID: kes.ID, Amount: n(100_00), QuoteID: quote().ID,
		HoldID: oh.ID, IdempotencyKey: key(t, "fx-other"),
	})
	wantPostingCode(t, err, "HOLD_WALLET_MISMATCH")

	tx, err := svc.Convert(ctx, ConvertRequest{
		FromWalletID: usd.ID, ToWalletID: kes.ID, Amount: n(400_00), QuoteID: quote().ID,
		HoldID: h.ID, IdempotencyKey: key(t, "fx"),
	})
	if err != nil {
		t.Fatalf("Convert with hold: %v", err)
	}
	if tx.EntityType != EntityHold || tx.EntityID != h.ID {
		t.Fatalf("entity = %s/%s, want hold %s", tx.EntityType, tx.EntityID, h.ID)
	}
	got, err := repo.Hold(ctx, h.ID)
	if err != nil || got.Status != HoldCaptured || got.Remaining.Sign() != 0 {
		t.Fatalf("hold after capture: %v %+v", err, got)
	}
	// The wallet funded the hold earlier; the capture does not touch it again.
	balanceOf(t, repo, ctx, usd.AccountID, "60000")
	balanceOf(t, repo, ctx, kes.AccountID, "5200000")

	// A captured hold cannot be captured again, released, or topped up.
	_, err = svc.Convert(ctx, ConvertRequest{
		FromWalletID: usd.ID, ToWalletID: kes.ID, Amount: n(400_00), QuoteID: quote().ID,
		HoldID: h.ID, IdempotencyKey: key(t, "fx2"),
	})
	wantPostingCode(t, err, "HOLD_NOT_ACTIVE")

	// A released hold cannot be captured either.
	rh := newHold(t, svc, ctx, usd, 50_00)
	if _, err := svc.ReleaseHold(ctx, HoldAmountRequest{HoldID: rh.ID, UserID: user, IdempotencyKey: key(t, "rel")}); err != nil {
		t.Fatal(err)
	}
	_, err = svc.Convert(ctx, ConvertRequest{
		FromWalletID: usd.ID, ToWalletID: kes.ID, Amount: n(50_00), QuoteID: quote().ID,
		HoldID: rh.ID, IdempotencyKey: key(t, "fx3"),
	})
	wantPostingCode(t, err, "HOLD_NOT_ACTIVE")

	assertLedgerHealthy(t, repo, ctx)
	for _, ccy := range []string{"USD", "KES"} {
		tb, err := repo.TrialBalance(ctx, ccy, time.Time{})
		if err != nil || !tb.Balanced {
			t.Fatalf("%s trial balance out: %+v %v", ccy, tb, err)
		}
	}
}
