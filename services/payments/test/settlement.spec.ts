import { LedgerError } from '../src/core-ledger/core-ledger.client';
import { SettlementService } from '../src/intents/settlement.service';
import { PaymentIntent } from '../src/intents/intents.repository';
import { RailCallback } from '../src/rails/rail-provider';

/**
 * Settlement is the code that decides money moved, so these tests are about
 * the four things that can go wrong with that decision:
 *
 *   1. a duplicate callback posting a second journal transaction;
 *   2. an intent marked SETTLED with nothing behind it in the ledger;
 *   3. an intent marked FAILED when the ledger's answer was "I don't know",
 *      after the rail has already moved the money;
 *   4. settling the amount that was *requested* when the rail moved another;
 *   5. a settlement or failure that commits without the outbox event telling
 *      the customer about it (or with two of them).
 *
 * Every real rail delivers callbacks at-least-once, so (1) is routine rather
 * than exceptional.
 */

function intent(over: Partial<PaymentIntent> = {}): PaymentIntent {
  return {
    id: 'pi_1',
    partyId: 'party_1',
    direction: 'DEPOSIT',
    amount: '250.00',
    currency: 'USD',
    walletId: 'wal_1',
    bankAccountId: null,
    merchantId: null,
    billReference: null,
    beneficiaryId: null,
    invoiceId: null,
    rail: 'stub',
    railRef: 'stub_collect_abc',
    status: 'PROCESSING',
    ledgerTxId: '',
    idempotencyKey: 'key-1',
    description: '',
    failureReason: '',
    metadata: {},
    createdAt: new Date(),
    settledAt: null,
    sourceWalletId: null,
    sourceCurrency: null,
    quoteId: null,
    sourceAmount: null,
    conversionRef: '',
    withdrawalFee: null,
    merchantFee: null,
    merchantFeeBps: null,
    merchantFeeFailedReason: null,
    ...over,
  };
}

function harness(over: { current?: PaymentIntent; settleWins?: boolean; withdrawalFee?: string | null; topupCredit?: string | null } = {}) {
  const current = over.current ?? intent();
  const calls = { deposits: 0, withdrawals: 0, transfers: 0, payConverted: 0, redeems: 0, markSettled: 0, markFailed: [] as string[] };
  let settled = over.settleWins ?? true;

  const intents = {
    findByRailRef: jest.fn(async () => current),
    find: jest.fn(async () => current),
    recordWithdrawalFee: jest.fn(async () => undefined),
    markSettled: jest.fn(async () => {
      calls.markSettled += 1;
      const won = settled;
      // Only the first caller wins, exactly as the SQL guard does.
      settled = false;
      return won;
    }),
    markFailed: jest.fn(async (_id: string, reason: string) => {
      calls.markFailed.push(reason);
      return true;
    }),
    setConversionRef: jest.fn(async () => true),
  };

  const ledger = {
    deposit: jest.fn(async (): Promise<unknown> => {
      calls.deposits += 1;
      return { id: 'tx_1', type: 'FIAT_DEPOSIT', status: 'POSTED', created_at: '' };
    }),
    withdraw: jest.fn(async (input: { fee?: string }): Promise<unknown> => {
      calls.withdrawals += 1;
      // Like core-ledger: an explicit fee shows up as the fee leg.
      const entries = input.fee ? [{ line_no: 3, account_id: 'fee', direction: 'CREDIT', currency: 'KES', amount: input.fee, running_balance: '0', description: 'Withdrawal fee' }] : [];
      return { id: 'tx_2', type: 'FIAT_WITHDRAWAL', status: 'POSTED', created_at: '', entries };
    }),
    postProductMovement: jest.fn(async (): Promise<unknown> => ({ id: 'tx_promo', type: 'PRODUCT', status: 'POSTED', created_at: '' })),
    transfer: jest.fn(async (): Promise<unknown> => {
      calls.transfers += 1;
      return { id: 'tx_3', type: 'INTERNAL_TRANSFER', status: 'POSTED', created_at: '' };
    }),
    payConverted: jest.fn(async (): Promise<unknown> => {
      calls.payConverted += 1;
      return { id: 'tx_4', type: 'FX_PAYMENT', status: 'POSTED', created_at: '' };
    }),
    redeem: jest.fn(async (): Promise<unknown> => {
      calls.redeems += 1;
      return { id: 'tx_5', type: 'USDX_REDEEM', status: 'POSTED', correlation_id: 'corr_1', saga_status: 'PENDING' };
    }),
    getTransfer: jest.fn(async (): Promise<unknown> => ({ correlation_id: 'corr_1', kind: 'redeem', status: 'COMPLETED', amount: '10.000000', source_chain: 'eth', last_error: '' })),
    ensureWallet: jest.fn(async (_party: string, _currency: string): Promise<unknown> => ({ id: 'wal_2', user_id: 'party_2', currency: 'USD', chain: '', status: 'ACTIVE' })),
  };

  const banks = { findBeneficiary: jest.fn(async (): Promise<unknown> => null) };
  const invoices = {
    markPaid: jest.fn(async () => undefined),
    markLockUsed: jest.fn(async () => undefined),
    find: jest.fn(async (id: string) => ({ id, number: 'INV-2026-0001', issuerPartyId: 'party_2', payerPartyId: 'party_1', amount: '1000.00', currency: 'KES', status: 'OPEN' })),
  };
  // A transaction that runs its callback against a marker executor, so the
  // tests can assert that every write which must commit together was handed
  // the same one. The real rollback behaviour is covered against Postgres in
  // outbox.e2e-spec.ts.
  // Empty rows: the planning budget check inside finalize finds no budget.
  const tx = { query: jest.fn(async () => ({ rows: [] })) };
  const db = { transaction: jest.fn(async (fn: (q: unknown) => Promise<unknown>) => fn(tx)) };
  const outbox = { enqueue: jest.fn(async () => 'evt_1') };
  const relay = { kick: jest.fn() };

  const mpesa = {
    withdrawalFee: jest.fn(async () => over.withdrawalFee ?? null),
    topupCredit: jest.fn(async () => over.topupCredit ?? null),
  };

  const service = new SettlementService(
    intents as never,
    banks as never,
    invoices as never,
    ledger as never,
    db as never,
    outbox as never,
    relay as never,
    mpesa as never,
  );

  return { service, intents, ledger, banks, invoices, db, tx, outbox, relay, mpesa, calls, current };
}

const callback = (over: Partial<RailCallback> = {}): RailCallback => ({
  railRef: 'stub_collect_abc',
  status: 'SETTLED',
  raw: {},
  ...over,
});

describe('SettlementService', () => {
  it('posts one journal transaction and marks the intent settled', async () => {
    const h = harness();
    await h.service.onRailCallback('stub', callback());

    expect(h.calls.deposits).toBe(1);
    expect(h.intents.markSettled).toHaveBeenCalledWith('pi_1', 'tx_1', h.tx);
  });

  it('writes the payment.settled event in the same transaction as the status change', async () => {
    // Before the outbox this was a POST after the fact, and a notifications
    // outage at that moment meant the customer was never told.
    const h = harness();
    await h.service.onRailCallback('stub', callback());

    expect(h.db.transaction).toHaveBeenCalledTimes(1);
    expect(h.outbox.enqueue).toHaveBeenCalledWith(
      h.tx,
      expect.objectContaining({
        event: 'payment.settled',
        partyId: 'party_1',
        payload: expect.objectContaining({ intentId: 'pi_1', amount: '250.00', ledgerTxId: 'tx_1' }),
      }),
    );
    // Kicked only after the transaction resolved, so the relay can see the row.
    expect(h.relay.kick).toHaveBeenCalledTimes(1);
  });

  it('does nothing for a callback on an intent that is already settled', async () => {
    // The guard that makes at-least-once delivery harmless. An already-set
    // ledger_tx_id means a previous callback got there first.
    const h = harness({ current: intent({ ledgerTxId: 'tx_1', status: 'SETTLED' }) });
    await h.service.onRailCallback('stub', callback());

    expect(h.calls.deposits).toBe(0);
    expect(h.intents.markSettled).not.toHaveBeenCalled();
  });

  it('does not notify twice when two callbacks race', async () => {
    // Both post the same idempotency key, so core-ledger returns the same
    // transaction to both and nothing moves twice — but only the caller that
    // wins the UPDATE should tell the customer their money arrived.
    const h = harness();
    await h.service.settle(h.current, '250.00');
    await h.service.settle(h.current, '250.00');

    expect(h.calls.markSettled).toBe(2);
    expect(h.outbox.enqueue).toHaveBeenCalledTimes(1);
  });

  it('does not book an amount the callback chose, leaving the intent for review', async () => {
    // A callback that disagrees with the intent may be a partial collection,
    // a fee, or forged. None of those may be booked automatically.
    const h = harness();
    await h.service.onRailCallback('stub', callback({ amount: '99999.00' }));

    expect(h.ledger.deposit).not.toHaveBeenCalled();
    expect(h.calls.markSettled).toBe(0);
  });

  it('settles when the callback amount matches the intent', async () => {
    const h = harness();
    await h.service.onRailCallback('stub', callback({ amount: '250.00' }));

    expect(h.ledger.deposit).toHaveBeenCalledWith(expect.objectContaining({ amount: '250.00' }));
  });

  it('derives the ledger idempotency key from the intent, never randomly', async () => {
    const h = harness();
    await h.service.onRailCallback('stub', callback());

    expect(h.ledger.deposit).toHaveBeenCalledWith(expect.objectContaining({ idempotencyKey: 'payments:pi_1' }));
  });

  it('fails the intent when the ledger refuses terminally', async () => {
    // A 4xx is the ledger saying this movement is not allowed and will say so
    // identically forever — overdrawn, frozen, closed period.
    const h = harness();
    h.ledger.withdraw.mockRejectedValueOnce(
      new LedgerError('rejected', 409, '{"code":"INSUFFICIENT_FUNDS"}'),
    );
    const withdrawal = intent({ direction: 'WITHDRAWAL' });
    h.intents.findByRailRef.mockResolvedValueOnce(withdrawal);

    await h.service.onRailCallback('stub', callback());

    expect(h.calls.markFailed).toHaveLength(1);
    expect(h.calls.markFailed[0]).toContain('INSUFFICIENT_FUNDS');
  });

  it('records the fee leg of a settled withdrawal for the withdrawal promise', async () => {
    const h = harness();
    h.ledger.withdraw.mockResolvedValueOnce({
      id: 'tx_2',
      type: 'FIAT_WITHDRAWAL',
      status: 'POSTED',
      created_at: '',
      entries: [
        { direction: 'DEBIT', amount: '100.00', description: 'Withdrawal' },
        { direction: 'CREDIT', amount: '1.50', description: 'Withdrawal fee' },
      ],
    });
    h.intents.findByRailRef.mockResolvedValueOnce(intent({ direction: 'WITHDRAWAL' }));

    await h.service.onRailCallback('stub', callback());

    expect(h.intents.recordWithdrawalFee).toHaveBeenCalledWith('pi_1', '1.50', h.tx);
  });

  it('does NOT fail the intent when the ledger answer is unknown', async () => {
    // The most important case here. A 5xx or a network error means the rail
    // moved the money and we cannot tell whether the ledger recorded it.
    // Marking FAILED would be a lie; re-throwing makes the rail retry, and the
    // idempotency key makes that retry safe.
    const h = harness();
    h.ledger.deposit.mockRejectedValueOnce(new LedgerError('upstream', 503, 'service unavailable'));

    await expect(h.service.onRailCallback('stub', callback())).rejects.toThrow();
    expect(h.calls.markFailed).toHaveLength(0);
    expect(h.intents.markSettled).not.toHaveBeenCalled();
    expect(h.outbox.enqueue).not.toHaveBeenCalled();
  });

  it('marks an intent failed when the rail reports failure', async () => {
    const h = harness();
    await h.service.onRailCallback('stub', callback({ status: 'FAILED', failureReason: 'insufficient funds at bank' }));

    expect(h.calls.deposits).toBe(0);
    expect(h.calls.markFailed[0]).toBe('insufficient funds at bank');
    expect(h.outbox.enqueue).toHaveBeenCalledWith(
      h.tx,
      expect.objectContaining({ event: 'payment.failed', payload: expect.objectContaining({ reason: 'insufficient funds at bank' }) }),
    );
  });

  it('does not emit payment.failed when the intent was already terminal', async () => {
    // A late failure callback for money that already landed, or a rail
    // repeating its failure: the status guard updates nothing, and the
    // customer must not be told their payment failed (again, or wrongly).
    const h = harness();
    h.intents.markFailed.mockResolvedValueOnce(false);
    await h.service.onRailCallback('stub', callback({ status: 'FAILED', failureReason: 'late' }));

    expect(h.outbox.enqueue).not.toHaveBeenCalled();
    expect(h.relay.kick).not.toHaveBeenCalled();
  });

  it('waits rather than acting on a non-terminal rail status', async () => {
    const h = harness();
    await h.service.onRailCallback('stub', callback({ status: 'PROCESSING' }));

    expect(h.calls.deposits).toBe(0);
    expect(h.calls.markFailed).toHaveLength(0);
  });

  it('ignores a callback whose reference matches no intent', async () => {
    // Not an error worth throwing over: 500-ing at a rail makes it retry
    // forever, and a reference this platform never issued is either another
    // tenant's or a replay from before a database reset.
    const h = harness();
    h.intents.findByRailRef.mockResolvedValueOnce(null as never);

    await expect(h.service.onRailCallback('stub', callback({ railRef: 'nope' }))).resolves.toBeUndefined();
    expect(h.calls.deposits).toBe(0);
  });

  it('marks the invoice paid when the intent settles one', async () => {
    const h = harness({ current: intent({ direction: 'WITHDRAWAL', invoiceId: 'inv_1' }) });
    await h.service.onRailCallback('stub', callback());

    expect(h.invoices.markPaid).toHaveBeenCalledWith('inv_1', 'pi_1', h.tx);
  });

  it('spends the price-lock in the same transaction that marks the invoice paid', async () => {
    const h = harness({ current: intent({ direction: 'WITHDRAWAL', invoiceId: 'inv_1', metadata: { priceLockId: 'pl_1' } }) });
    await h.service.onRailCallback('stub', callback());

    expect(h.invoices.markLockUsed).toHaveBeenCalledWith('pl_1', h.tx);
  });

  it('credits a P2P payment to the payee in the payer\'s own currency, with no conversion', async () => {
    const h = harness();
    h.banks.findBeneficiary.mockResolvedValue({ partyId: 'party_1', kind: 'WALLET', targetPartyId: 'party_2', accountRef: '', name: 'Recipient' });
    h.ledger.ensureWallet.mockImplementation(async (_party: string, currency: string) => ({ id: `wal_${currency.toLowerCase()}_2`, user_id: 'party_2', currency, chain: '', status: 'ACTIVE' }));
    await h.service.settle(intent({ direction: 'TRANSFER', beneficiaryId: 'ben_1', currency: 'USD', sourceWalletId: 'wal_usd', sourceCurrency: 'USD' }), '250.00');

    expect(h.ledger.ensureWallet).toHaveBeenCalledWith('party_2', 'USD');
    expect(h.ledger.transfer).toHaveBeenCalledWith(expect.objectContaining({ toWalletId: 'wal_usd_2', amount: '250.00' }));
    expect(h.calls.payConverted).toBe(0);
  });

  describe('cross-currency TRANSFER (slice 4a)', () => {
    const cross = (over: Partial<PaymentIntent> = {}) =>
      intent({
        direction: 'TRANSFER',
        beneficiaryId: 'ben_1',
        amount: '1000.00',
        currency: 'KES',
        sourceWalletId: 'wal_btc',
        sourceCurrency: 'BTC',
        quoteId: 'q_1',
        sourceAmount: '0.01000000',
        ...over,
      });

    function harnessWithPayee() {
      const h = harness();
      h.banks.findBeneficiary.mockResolvedValue({ partyId: 'party_1', kind: 'WALLET', targetPartyId: 'party_2', accountRef: '', name: 'Recipient' });
      h.ledger.ensureWallet.mockImplementation(async (_party: string, currency: string) => ({
        id: `wal_${currency.toLowerCase()}_2`,
        user_id: 'party_2',
        currency,
        chain: '',
        status: 'ACTIVE',
      }));
      return h;
    }

    it('settles through /fx/payments with the stored source wallet, amount and quote', async () => {
      const h = harnessWithPayee();
      await h.service.settle(cross(), '1000.00');

      expect(h.calls.payConverted).toBe(1);
      expect(h.ledger.payConverted).toHaveBeenCalledWith({
        fromWalletId: 'wal_btc',
        toWalletId: 'wal_kes_2',
        amount: '0.01000000',
        quoteId: 'q_1',
        reference: 'pi_1',
        idempotencyKey: 'payments:pi_1',
        actor: 'party_1',
      });
      expect(h.calls.transfers).toBe(0);
      expect(h.intents.markSettled).toHaveBeenCalledWith('pi_1', 'tx_4', h.tx);
    });

    it('fails the intent when the ledger refuses the quote terminally', async () => {
      const h = harnessWithPayee();
      h.ledger.payConverted.mockRejectedValueOnce(
        new LedgerError('rejected', 409, '{"code":"QUOTE_EXPIRED"}'),
      );

      await h.service.settle(cross(), '1000.00');

      expect(h.calls.markFailed).toHaveLength(1);
      expect(h.calls.markFailed[0]).toContain('QUOTE_EXPIRED');
      expect(h.intents.markSettled).not.toHaveBeenCalled();
    });

    it('does NOT fail the intent when the ledger answer is unknown', async () => {
      const h = harnessWithPayee();
      h.ledger.payConverted.mockRejectedValueOnce(new LedgerError('upstream', 503, 'service unavailable'));

      await expect(h.service.settle(cross(), '1000.00')).rejects.toThrow();
      expect(h.calls.markFailed).toHaveLength(0);
    });

    it('checks the booked net covers the invoice amount and settles when it does', async () => {
      const h = harnessWithPayee();
      // PayConverted stamps gross/fee/net into the transaction metadata, in
      // the target currency's smallest units: 1000.00 KES is 100000.
      h.ledger.payConverted.mockResolvedValueOnce({
        id: 'tx_4',
        type: 'FX_PAYMENT',
        status: 'POSTED',
        created_at: '',
        metadata: { gross: '101010', fee: '1010', net: '100000' },
      });

      await h.service.settle(cross({ invoiceId: 'inv_1' }), '1000.00');

      expect(h.intents.markSettled).toHaveBeenCalled();
      expect(h.invoices.markPaid).toHaveBeenCalledWith('inv_1', 'pi_1', h.tx);
    });

    it('fails loudly — throws, settles nothing — when the booked net is below the invoice amount', async () => {
      const h = harnessWithPayee();
      h.ledger.payConverted.mockResolvedValueOnce({
        id: 'tx_4',
        type: 'FX_PAYMENT',
        status: 'POSTED',
        created_at: '',
        metadata: { gross: '100909', fee: '1009', net: '99900' }, // 999.00 KES
      });

      await expect(h.service.settle(cross({ invoiceId: 'inv_1' }), '1000.00')).rejects.toThrow('below invoice');
      expect(h.intents.markSettled).not.toHaveBeenCalled();
      expect(h.invoices.markPaid).not.toHaveBeenCalled();
    });

    it('fails loudly when the transaction carries no metadata.net rather than passing silently', async () => {
      const h = harnessWithPayee();
      h.ledger.payConverted.mockResolvedValueOnce({
        id: 'tx_4',
        type: 'FX_PAYMENT',
        status: 'POSTED',
        created_at: '',
        metadata: { gross: '101010', fee: '1010' },
      });

      await expect(h.service.settle(cross({ invoiceId: 'inv_1' }), '1000.00')).rejects.toThrow('metadata.net');
      expect(h.intents.markSettled).not.toHaveBeenCalled();
    });
  });

  describe('completeConversion — the USD-X two-step (slice 4a)', () => {
    function converting(over: Partial<PaymentIntent> = {}) {
      return intent({
        direction: 'TRANSFER',
        beneficiaryId: 'ben_1',
        amount: '10.00',
        currency: 'USD',
        walletId: 'wal_usdx',
        rail: 'internal',
        status: 'CONVERTING',
        sourceWalletId: 'wal_usdx',
        sourceCurrency: 'USDX',
        quoteId: null,
        sourceAmount: '10.00',
        conversionRef: 'corr_1',
        ...over,
      });
    }

    function harnessWithPayee() {
      const h = harness();
      h.banks.findBeneficiary.mockResolvedValue({ partyId: 'party_1', kind: 'WALLET', targetPartyId: 'party_2', accountRef: '', name: 'Recipient' });
      h.ledger.ensureWallet.mockImplementation(async (party: string, currency: string) => ({
        id: party === 'party_1' ? `wal_${currency.toLowerCase()}_1` : `wal_${currency.toLowerCase()}_2`,
        user_id: party,
        currency,
        chain: '',
        status: 'ACTIVE',
      }));
      return h;
    }

    it('transfers the redeemed USD to the payee once the saga is COMPLETED', async () => {
      const h = harnessWithPayee();
      await h.service.completeConversion(converting());

      // The payer's USD wallet (the redemption target) was ensured again —
      // idempotently — and the payee's wallet in the intent currency.
      expect(h.ledger.ensureWallet).toHaveBeenCalledWith('party_1', 'USD');
      expect(h.ledger.ensureWallet).toHaveBeenCalledWith('party_2', 'USD');
      expect(h.ledger.transfer).toHaveBeenCalledWith({
        fromWalletId: 'wal_usd_1',
        toWalletId: 'wal_usd_2',
        amount: '10.00',
        reference: 'pi_1',
        idempotencyKey: 'payments:pi_1',
        actor: 'party_1',
      });
      expect(h.intents.markSettled).toHaveBeenCalledWith('pi_1', 'tx_3', h.tx);
    });

    it('converts the redeemed USD across the stored quote for a non-USD target', async () => {
      const h = harnessWithPayee();
      const kes = converting({ currency: 'KES', amount: '1000.00', quoteId: 'q_1', sourceAmount: '7.80' });
      await h.service.completeConversion(kes);

      expect(h.ledger.payConverted).toHaveBeenCalledWith({
        fromWalletId: 'wal_usd_1',
        toWalletId: 'wal_kes_2',
        amount: '7.80',
        quoteId: 'q_1',
        reference: 'pi_1',
        idempotencyKey: 'payments:pi_1',
        actor: 'party_1',
      });
      expect(h.intents.markSettled).toHaveBeenCalled();
    });

    it('marks the intent FAILED with QUOTE_EXPIRED_DURING_CONVERSION when the quote died during the burn', async () => {
      const h = harnessWithPayee();
      h.ledger.payConverted.mockRejectedValueOnce(
        new LedgerError('rejected', 409, '{"code":"QUOTE_EXPIRED"}'),
      );
      await h.service.completeConversion(converting({ currency: 'KES', quoteId: 'q_1', sourceAmount: '7.80' }));

      expect(h.calls.markFailed).toHaveLength(1);
      expect(h.calls.markFailed[0]).toContain('QUOTE_EXPIRED_DURING_CONVERSION');
      expect(h.calls.markFailed[0]).toContain('the redeemed USD remains in the payer');
      expect(h.intents.markSettled).not.toHaveBeenCalled();
    });

    it('fails the intent with the saga reason when the redemption FAILED (the ledger reverses it)', async () => {
      const h = harnessWithPayee();
      h.ledger.getTransfer.mockResolvedValueOnce({
        correlation_id: 'corr_1',
        kind: 'redeem',
        status: 'FAILED',
        amount: '10.000000',
        source_chain: 'eth',
        last_error: 'burn never confirmed',
      });
      await h.service.completeConversion(converting());

      expect(h.calls.markFailed).toHaveLength(1);
      expect(h.calls.markFailed[0]).toContain('burn never confirmed');
      expect(h.calls.transfers).toBe(0);
      expect(h.calls.payConverted).toBe(0);
    });

    it('waits on a saga that is still in flight', async () => {
      const h = harnessWithPayee();
      h.ledger.getTransfer.mockResolvedValueOnce({
        correlation_id: 'corr_1',
        kind: 'redeem',
        status: 'BURN_CONFIRMED',
        amount: '10.000000',
        source_chain: 'eth',
        last_error: '',
      });
      await h.service.completeConversion(converting());

      expect(h.calls.transfers).toBe(0);
      expect(h.calls.markFailed).toHaveLength(0);
    });

    it('re-posts the redemption under the same idempotency key when the crash window left conversion_ref empty', async () => {
      const h = harnessWithPayee();
      await h.service.completeConversion(converting({ conversionRef: '' }));

      expect(h.calls.redeems).toBe(1);
      expect(h.ledger.redeem).toHaveBeenCalledWith({
        usdxWalletId: 'wal_usdx',
        fiatWalletId: 'wal_usd_1',
        amount: '10.00',
        idempotencyKey: 'payments:pi_1:redeem',
        actor: 'party_1',
      });
      expect(h.intents.setConversionRef).toHaveBeenCalledWith('pi_1', 'corr_1');
      // The saga state is only meaningful once the transfer row exists.
      expect(h.calls.transfers).toBe(0);
    });

    it('does nothing for an intent that is no longer CONVERTING', async () => {
      const h = harnessWithPayee();
      await h.service.completeConversion(converting({ status: 'SETTLED', ledgerTxId: 'tx_9' }));

      expect(h.calls.redeems).toBe(0);
      expect(h.calls.transfers).toBe(0);
      expect(h.ledger.getTransfer).not.toHaveBeenCalled();
    });
  });

  describe('M-Pesa charges', () => {
    const withdrawal = (over: Partial<PaymentIntent> = {}) =>
      intent({ direction: 'WITHDRAWAL', rail: 'mpesa', currency: 'KES', amount: '500.00', ...over });

    it('debits the amount plus the B2C fee, posts that fee, and records it for the promise refund', async () => {
      const h = harness({ current: withdrawal(), withdrawalFee: '11.00' });
      await h.service.onRailCallback('mpesa', callback());
      expect(h.ledger.withdraw).toHaveBeenCalledWith(expect.objectContaining({ amount: '511.00', fee: '11.00' }));
      expect(h.intents.recordWithdrawalFee).toHaveBeenCalledWith('pi_1', '11.00', h.tx);
    });

    it('sends no fee when no tariff is configured, leaving the ledger fee as it was', async () => {
      const h = harness({ current: withdrawal(), withdrawalFee: null });
      await h.service.onRailCallback('mpesa', callback());
      expect(h.ledger.withdraw).toHaveBeenCalledWith(expect.not.objectContaining({ fee: expect.anything() }));
      expect(h.ledger.withdraw).toHaveBeenCalledWith(expect.objectContaining({ amount: '500.00' }));
    });

    it('never asks for an M-Pesa fee on another rail', async () => {
      const h = harness({ current: withdrawal({ rail: 'stub' }), withdrawalFee: '11.00' });
      await h.service.onRailCallback('stub', callback());
      expect(h.mpesa.withdrawalFee).not.toHaveBeenCalled();
      expect(h.ledger.withdraw).toHaveBeenCalledWith(expect.objectContaining({ amount: '500.00' }));
    });

    it('credits the C2B charge back once under promo-c2b:<intent> after an M-Pesa top-up settles', async () => {
      const h = harness({ current: intent({ rail: 'mpesa', currency: 'KES', amount: '100.00' }), topupCredit: '5.00' });
      await h.service.onRailCallback('mpesa', callback());
      expect(h.ledger.postProductMovement).toHaveBeenCalledTimes(1);
      expect(h.ledger.postProductMovement).toHaveBeenCalledWith(
        expect.objectContaining({ product: 'PROMO_CREDIT', amount: '5.00', walletId: 'wal_1', idempotencyKey: 'promo-c2b:pi_1' }),
      );
    });

    it('credits nothing when the top-up is not eligible', async () => {
      const h = harness({ current: intent({ rail: 'mpesa', currency: 'KES' }), topupCredit: null });
      await h.service.onRailCallback('mpesa', callback());
      expect(h.ledger.postProductMovement).not.toHaveBeenCalled();
    });
  });
});
