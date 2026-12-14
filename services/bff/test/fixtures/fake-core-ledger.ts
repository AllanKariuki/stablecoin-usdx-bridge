import http, { Server } from 'node:http';
import { AddressInfo } from 'node:net';

/**
 * A minimal, in-memory stand-in for core-ledger's real HTTP API — enough of
 * its actual response shapes (snake_case, decimal-string amounts) for bff's
 * e2e specs to exercise CoreLedgerClient and every translation layer for
 * real, over a real HTTP connection, rather than mocking fetch() and
 * risking the test drifting from what a real response looks like.
 */
export class FakeCoreLedger {
  private server: Server;
  private wallets = new Map<string, FakeWallet>();
  private sagas = new Map<string, Record<string, unknown>>();
  /** The X-User-Id core-ledger last saw on a write — what its actor() would stamp as initiated_by. */
  lastActor = '';
  /** The Authorization header core-ledger last saw — bff's service-account bearer (H2). */
  lastAuth = '';
  /** Every write core-ledger was asked to post, for asserting a rejected request never reached it. */
  writes: Array<{ path: string; actor: string }> = [];
  private transactions: Array<{ id: string; user_id: string; created_at: string; amount: string; type: string }> = [];
  /** The query GET /transactions last saw — what the type filter contracts on. */
  lastTransactionsQuery: { userId: string; types: string[]; cursor: string } | null = null;
  private nextId = 1;

  constructor() {
    this.server = http.createServer((req, res) => this.handle(req, res));
  }

  async listen(): Promise<string> {
    await new Promise<void>((resolve) => this.server.listen(0, '127.0.0.1', resolve));
    const { port } = this.server.address() as AddressInfo;
    return `http://127.0.0.1:${port}`;
  }

  async close(): Promise<void> {
    await new Promise<void>((resolve, reject) => this.server.close((err) => (err ? reject(err) : resolve())));
  }

  private handle(req: http.IncomingMessage, res: http.ServerResponse): void {
    this.lastAuth = String(req.headers.authorization ?? '');
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const rawBody = Buffer.concat(chunks).toString('utf8');
      const body = rawBody ? JSON.parse(rawBody) : {};
      try {
        this.route(req, res, body);
      } catch (err) {
        this.json(res, 500, { error: err instanceof Error ? err.message : String(err), code: 'INTERNAL' });
      }
    });
  }

  private route(req: http.IncomingMessage, res: http.ServerResponse, body: Record<string, unknown>): void {
    const url = new URL(req.url ?? '/', 'http://internal');
    const method = req.method ?? 'GET';

    if (method === 'GET' && url.pathname === '/healthz') {
      return this.json(res, 200, { status: 'ok' });
    }

    if (method === 'POST' && url.pathname === '/wallets') {
      const userId = String(body.user_id);
      const currency = String(body.currency ?? 'USD');
      const chain = String(body.chain ?? '');
      const existing = [...this.wallets.values()].find(
        (w) => w.user_id === userId && w.currency === currency && w.chain === chain,
      );
      if (existing) return this.json(res, 201, this.renderWallet(existing));
      const wallet: FakeWallet = {
        id: `wallet-${this.nextId++}`,
        user_id: userId,
        currency,
        chain,
        address: String(body.address ?? ''),
        label: String(body.label ?? ''),
        is_default: false,
        balance: currency === 'USDX' ? '0.000000' : '0.00',
      };
      this.wallets.set(wallet.id, wallet);
      return this.json(res, 201, this.renderWallet(wallet));
    }

    if (method === 'GET' && url.pathname === '/currencies') {
      return this.json(res, 200, {
        currencies: [
          { code: 'USD', kind: 'FIAT', decimals: 2, name: 'US Dollar', native_chain: '' },
          { code: 'KES', kind: 'FIAT', decimals: 2, name: 'Kenyan Shilling', native_chain: '' },
          { code: 'BTC', kind: 'CRYPTO', decimals: 8, name: 'Bitcoin', native_chain: 'BITCOIN' },
          { code: 'ETH', kind: 'CRYPTO', decimals: 18, name: 'Ether', native_chain: 'ETHEREUM' },
          { code: 'SOL', kind: 'CRYPTO', decimals: 9, name: 'Solana', native_chain: 'SOLANA' },
          { code: 'USDX', kind: 'CRYPTO', decimals: 6, name: 'USD-X', native_chain: '' },
        ],
      });
    }

    const usersWalletsMatch = url.pathname.match(/^\/users\/([^/]+)\/wallets$/);
    if (method === 'GET' && usersWalletsMatch) {
      const userId = decodeURIComponent(usersWalletsMatch[1]);
      const wallets = [...this.wallets.values()].filter((w) => w.user_id === userId).map((w) => this.renderWallet(w));
      return this.json(res, 200, { wallets });
    }

    const walletMatch = url.pathname.match(/^\/wallets\/([^/]+)$/);
    if (method === 'GET' && walletMatch) {
      const wallet = this.wallets.get(decodeURIComponent(walletMatch[1]));
      if (!wallet) return this.json(res, 404, { error: 'not found', code: 'UNKNOWN_WALLET' });
      return this.json(res, 200, this.renderWallet(wallet));
    }

    if (method === 'PATCH' && walletMatch) {
      const wallet = this.wallets.get(decodeURIComponent(walletMatch[1]));
      if (!wallet) return this.json(res, 404, { error: 'not found', code: 'UNKNOWN_WALLET' });
      if (body.is_default === false) {
        return this.json(res, 400, { error: 'is_default can only be set to true', code: 'BAD_REQUEST' });
      }
      if (body.is_default !== undefined && body.is_default) {
        for (const w of this.wallets.values()) {
          if (w.user_id === wallet.user_id && w.currency === wallet.currency) w.is_default = false;
        }
        wallet.is_default = true;
      }
      if (body.label !== undefined) wallet.label = String(body.label);
      return this.json(res, 200, this.renderWallet(wallet));
    }

    const statementMatch = url.pathname.match(/^\/wallets\/([^/]+)\/statement$/);
    if (method === 'GET' && statementMatch) {
      const walletId = decodeURIComponent(statementMatch[1]);
      const wallet = this.wallets.get(walletId);
      if (!wallet) return this.json(res, 404, { error: 'not found', code: 'UNKNOWN_WALLET' });
      return this.json(res, 200, {
        wallet_id: walletId,
        currency: wallet.currency,
        entries: [
          {
            seq: 1,
            transaction_id: 'tx-1',
            direction: 'CREDIT',
            amount: '50.00',
            running_balance: wallet.balance,
            currency: wallet.currency,
            value_date: '2026-01-01',
            description: 'test entry',
          },
        ],
      });
    }

    if (
      method === 'POST' &&
      (url.pathname === '/deposits' || url.pathname === '/withdrawals' || url.pathname === '/transfers')
    ) {
      this.lastActor = String(req.headers['x-user-id'] ?? '');
      this.writes.push({ path: url.pathname, actor: this.lastActor });
      const walletId = String(body.wallet_id ?? body.from_wallet_id);
      const wallet = this.wallets.get(walletId);
      if (!wallet) return this.json(res, 404, { error: 'no such wallet', code: 'UNKNOWN_WALLET' });
      const tx = {
        id: `tx-${this.nextId++}`,
        user_id: wallet.user_id,
        created_at: new Date().toISOString(),
        amount: String(body.amount),
        type: 'FIAT_DEPOSIT',
      };
      this.transactions.push(tx);
      return this.json(res, 201, this.renderTransaction(tx, wallet.currency));
    }

    if (method === 'POST' && url.pathname === '/fx/conversions') {
      this.lastActor = String(req.headers['x-user-id'] ?? '');
      this.writes.push({ path: url.pathname, actor: this.lastActor });
      const from = this.wallets.get(String(body.from_wallet_id));
      if (!from) return this.json(res, 404, { error: 'no such wallet', code: 'UNKNOWN_WALLET' });
      if (!this.wallets.has(String(body.to_wallet_id))) {
        return this.json(res, 404, { error: 'no such wallet', code: 'UNKNOWN_WALLET' });
      }
      const tx = {
        id: `tx-${this.nextId++}`,
        user_id: from.user_id,
        created_at: new Date().toISOString(),
        amount: String(body.amount),
        type: 'FX_CONVERSION',
      };
      this.transactions.push(tx);
      return this.json(res, 201, this.renderTransaction(tx, from.currency));
    }

    if (method === 'POST' && url.pathname === '/bridges') {
      this.lastActor = String(req.headers['x-user-id'] ?? '');
      this.writes.push({ path: url.pathname, actor: this.lastActor });
      const from = this.wallets.get(String(body.from_wallet_id));
      const to = this.wallets.get(String(body.to_wallet_id));
      if (!from) return this.json(res, 404, { error: 'no such wallet', code: 'UNKNOWN_WALLET' });
      if (!to) return this.json(res, 404, { error: 'no such wallet', code: 'UNKNOWN_WALLET' });
      const correlationId = `corr-${req.headers['idempotency-key']}`;
      const transfer = {
        correlation_id: correlationId,
        kind: 'BRIDGE',
        user_id: from.user_id,
        source_address: from.address,
        target_address: to.address,
        amount: Number(body.amount).toFixed(6),
        source_chain: from.chain,
        target_chain: to.chain,
        status: 'PENDING',
        source_tx_hash: '',
        dest_tx_hash: '',
        source_wallet_id: from.id,
        target_wallet_id: to.id,
        ledger_tx_id: '',
        attempts: 0,
        next_attempt_at: new Date().toISOString(),
        last_error: '',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      this.sagas.set(correlationId, transfer);
      return this.json(res, 202, transfer);
    }

    if (method === 'POST' && (url.pathname === '/issuances' || url.pathname === '/redemptions')) {
      this.lastActor = String(req.headers['x-user-id'] ?? '');
      const issuing = url.pathname === '/issuances';
      const usdx = this.wallets.get(String(body.usdx_wallet_id));
      if (!usdx) return this.json(res, 404, { error: 'no such wallet', code: 'UNKNOWN_WALLET' });
      const correlationId = `corr-${req.headers['idempotency-key']}`;
      if (!this.sagas.has(correlationId)) {
        this.sagas.set(correlationId, {
          correlation_id: correlationId,
          kind: issuing ? 'MINT' : 'REDEEM',
          user_id: usdx.user_id,
          source_address: issuing ? '' : usdx.address,
          target_address: issuing ? usdx.address : '',
          amount: Number(body.amount).toFixed(6),
          source_chain: issuing ? '' : usdx.chain,
          target_chain: issuing ? usdx.chain : '',
          status: 'PENDING',
          source_tx_hash: '',
          dest_tx_hash: '',
          source_wallet_id: issuing ? '' : usdx.id,
          target_wallet_id: issuing ? usdx.id : '',
          ledger_tx_id: `tx-${this.nextId++}`,
          attempts: 0,
          next_attempt_at: new Date().toISOString(),
          last_error: '',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
      }
      const saga = this.sagas.get(correlationId)!;
      const tx = {
        id: String(saga.ledger_tx_id),
        created_at: String(saga.created_at),
        amount: String(body.amount),
        type: issuing ? 'USDX_ISSUE' : 'USDX_REDEEM',
      };
      return this.json(res, 202, {
        ...this.renderTransaction(tx, issuing ? 'USD' : 'USDX'),
        correlation_id: correlationId,
        saga_status: saga.status,
      });
    }

    const transferMatch = url.pathname.match(/^\/transfers\/([^/]+)$/);
    if (method === 'GET' && transferMatch) {
      const saga = this.sagas.get(decodeURIComponent(transferMatch[1]));
      if (!saga) return this.json(res, 404, { error: 'not found', code: 'TRANSFER_NOT_FOUND' });
      return this.json(res, 200, saga);
    }

    if (method === 'GET' && url.pathname === '/transactions') {
      const userId = url.searchParams.get('user_id') ?? '';
      const limit = Number(url.searchParams.get('limit') ?? '50');
      // The repeated/comma-separated `type` filter, applied before the limit
      // exactly as core-ledger's SQL does.
      const types = url.searchParams
        .getAll('type')
        .flatMap((value) => value.split(','))
        .map((value) => value.trim())
        .filter(Boolean);
      this.lastTransactionsQuery = { userId, types, cursor: url.searchParams.get('cursor') ?? '' };
      const matched = this.transactions
        .filter((t) => t.user_id === userId)
        .filter((t) => types.length === 0 || types.includes(t.type))
        .slice(0, limit);
      return this.json(res, 200, {
        transactions: matched.map((t) => this.renderTransaction(t, 'USD')),
        next_cursor: '',
      });
    }

    this.json(res, 404, { error: 'no route', code: 'NOT_FOUND' });
  }

  /** Moves a saga along as the worker would, for specs that poll it. */
  advanceSaga(correlationId: string, patch: Record<string, unknown>): void {
    const saga = this.sagas.get(correlationId);
    if (!saga) throw new Error(`no saga ${correlationId}`);
    Object.assign(saga, patch);
  }

  private renderWallet(w: FakeWallet) {
    return {
      id: w.id,
      user_id: w.user_id,
      currency: w.currency,
      chain: w.chain,
      address: w.address,
      status: 'ACTIVE',
      label: w.label,
      is_default: w.is_default,
      account_id: `acct-${w.id}`,
      balance: w.balance,
    };
  }

  private renderTransaction(t: { id: string; created_at: string; amount: string; type: string }, currency: string) {
    return {
      id: t.id,
      type: t.type,
      status: 'POSTED',
      reversed: false,
      value_date: '2026-01-01',
      description: 'test',
      external_ref: '',
      created_at: t.created_at,
      entries: [
        {
          line_no: 1,
          account_id: 'acct-1',
          direction: 'CREDIT',
          currency,
          amount: t.amount,
          running_balance: t.amount,
          description: 'test entry',
        },
      ],
    };
  }

  private json(res: http.ServerResponse, status: number, body: unknown): void {
    const payload = JSON.stringify(body);
    res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) });
    res.end(payload);
  }
}

interface FakeWallet {
  id: string;
  user_id: string;
  currency: string;
  chain: string;
  address: string;
  label: string;
  is_default: boolean;
  balance: string;
}
