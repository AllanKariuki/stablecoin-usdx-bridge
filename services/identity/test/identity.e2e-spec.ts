import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { bootstrapIdentityApp, closeIdentityIssuer, identityToken } from './fixtures/bootstrap';
import { FakeCoreLedger } from './fixtures/fake-core-ledger';
import { FakeKeycloak } from './fixtures/fake-keycloak';

describe('identity (e2e, against a fake Keycloak + fake core-ledger, real Postgres)', () => {
  let keycloak: FakeKeycloak;
  let coreLedger: FakeCoreLedger;
  let app: NestExpressApplication;

  beforeAll(async () => {
    keycloak = new FakeKeycloak();
    keycloak.seedUser({
      id: 'kc-alice',
      username: 'alice',
      email: 'alice@damp.local',
      firstName: 'Alice',
      lastName: 'A',
      emailVerified: true,
      credentialTypes: ['password', 'otp'],
      sessions: [{ id: 'sess-alice', ipAddress: '10.0.0.1', start: 1_700_000_000_000, lastAccess: 1_700_000_100_000, clients: { 'damp-portal': 'Portal' } }],
    });
    keycloak.seedUser({
      id: 'kc-bob',
      username: 'bob',
      email: 'bob@damp-demo.co',
      firstName: 'Bob',
      lastName: 'B',
      sessions: [{ id: 'sess-bob', ipAddress: '10.0.0.2', start: 1_700_000_000_000, lastAccess: 1_700_000_000_000, clients: {} }],
      attributes: { org_id: ['org_demo_co'] },
      groups: [{ id: 'g1', name: 'damp-demo-co', path: '/orgs/damp-demo-co' }],
    });
    keycloak.seedUser({ id: 'kc-carol', username: 'carol', email: 'carol@damp.local' }); // never logged in: no party
    const keycloakUrl = await keycloak.listen();

    coreLedger = new FakeCoreLedger();
    const coreLedgerUrl = await coreLedger.listen();

    app = await bootstrapIdentityApp(keycloakUrl, coreLedgerUrl);
  });

  afterAll(async () => {
    await app.close();
    await closeIdentityIssuer();
    await keycloak.close();
    await coreLedger.close();
  });

  /** A request as the caller that holds identity.resolve (auth-proxy). */
  const asResolver = async () => `Bearer ${await identityToken(['identity.resolve'], 'svc-auth-proxy')}`;
  /** A request as bff (identity.user-proxy) for the user-facing routes. */
  const asUserProxy = async () => `Bearer ${await identityToken(['identity.user-proxy'])}`;

  it('provisions a PERSON party on first resolve and ensures a default wallet', async () => {
    const res = await request(app.getHttpServer())
      .get('/internal/parties/by-subject/kc-alice')
      .set('Authorization', await asResolver())
      .expect(200);

    expect(res.body.party_id).toMatch(/^party_/);
    expect(res.body.org_id).toBe('');
    expect(coreLedger.walletRequests).toContainEqual({ user_id: res.body.party_id, currency: 'USD' });

    const party = await request(app.getHttpServer())
      .get(`/parties/${res.body.party_id}`)
      .set('Authorization', await asUserProxy())
      .expect(200);
    expect(party.body.type).toBe('PERSON');
    expect(party.body.email).toBe('alice@damp.local');
  });

  it('is idempotent: a second resolve returns the same party id with no repeat wallet-ensure call', async () => {
    const first = await request(app.getHttpServer())
      .get('/internal/parties/by-subject/kc-alice')
      .set('Authorization', await asResolver())
      .expect(200);
    const walletCallsBefore = coreLedger.walletRequests.length;

    const second = await request(app.getHttpServer())
      .get('/internal/parties/by-subject/kc-alice')
      .set('Authorization', await asResolver())
      .expect(200);

    expect(second.body.party_id).toBe(first.body.party_id);
    expect(coreLedger.walletRequests.length).toBe(walletCallsBefore);
  });

  it('provisions an ORGANIZATION party with an org membership when Keycloak reports org_id', async () => {
    const res = await request(app.getHttpServer())
      .get('/internal/parties/by-subject/kc-bob')
      .set('Authorization', await asResolver())
      .expect(200);

    expect(res.body.party_id).toMatch(/^party_/);
    expect(res.body.org_id).toMatch(/^org_/);

    const party = await request(app.getHttpServer())
      .get(`/parties/${res.body.party_id}`)
      .set('Authorization', await asUserProxy())
      .expect(200);
    expect(party.body.type).toBe('ORGANIZATION');
  });

  it('GET /parties/:id 404s for an unknown id', async () => {
    await request(app.getHttpServer())
      .get('/parties/does-not-exist')
      .set('Authorization', await asUserProxy())
      .expect(404);
  });

  it('GET /internal/parties/by-email resolves an existing party, case-insensitively, and never provisions', async () => {
    const alice = await request(app.getHttpServer())
      .get('/internal/parties/by-subject/kc-alice')
      .set('Authorization', await asResolver())
      .expect(200);
    const hit = await request(app.getHttpServer())
      .get('/internal/parties/by-email')
      .query({ email: 'Alice@DAMP.local' })
      .set('Authorization', await asResolver())
      .expect(200);
    expect(hit.body.party_id).toBe(alice.body.party_id);

    for (const email of ['carol@damp.local', 'nobody@damp.local']) {
      await request(app.getHttpServer())
        .get('/internal/parties/by-email')
        .query({ email })
        .set('Authorization', await asResolver())
        .expect(404);
    }
  });

  it('carries identity-service bearer authorization on the core-ledger wallet call (H2)', async () => {
    // The provisioning calls above already minted and cached the token via
    // the shared ServiceTokenClient (the fake Keycloak issues
    // 'fake-token'); assert the wire shape on a fresh resolve.
    await request(app.getHttpServer())
      .get('/internal/parties/by-subject/kc-alice')
      .set('Authorization', await asResolver())
      .expect(200);
    expect(coreLedger.lastAuth).toBe('Bearer fake-token');
  });

  describe('/me', () => {
    const partyOf = async (subject: string) =>
      (
        await request(app.getHttpServer())
          .get(`/internal/parties/by-subject/${subject}`)
          .set('Authorization', await asResolver())
          .expect(200)
      ).body.party_id as string;
    const asUser = async (partyId: string) => ({ Authorization: await asUserProxy(), 'x-user-id': partyId });

    it('returns default preferences, then persists and validates updates', async () => {
      const alice = await asUser(await partyOf('kc-alice'));
      const get = () => request(app.getHttpServer()).get('/me/preferences').set(alice);

      expect((await get().expect(200)).body).toEqual({ displayCurrency: 'USD', locale: 'en-KE', showCrypto: false });

      await request(app.getHttpServer())
        .put('/me/preferences')
        .set(alice)
        .send({ displayCurrency: 'KES', locale: 'sw-KE' })
        .expect(200);
      // Omitting showCrypto leaves it as it was (false); setting it persists.
      expect((await get().expect(200)).body).toEqual({ displayCurrency: 'KES', locale: 'sw-KE', showCrypto: false });
      await request(app.getHttpServer())
        .put('/me/preferences')
        .set(alice)
        .send({ displayCurrency: 'KES', locale: 'sw-KE', showCrypto: true })
        .expect(200);
      expect((await get().expect(200)).body).toEqual({ displayCurrency: 'KES', locale: 'sw-KE', showCrypto: true });
      await request(app.getHttpServer())
        .put('/me/preferences')
        .set(alice)
        .send({ displayCurrency: 'KES', locale: 'sw-KE' })
        .expect(200);
      expect((await get().expect(200)).body.showCrypto).toBe(true);
      await request(app.getHttpServer())
        .put('/me/preferences')
        .set(alice)
        .send({ displayCurrency: 'KES', locale: 'sw-KE', showCrypto: 'yes' })
        .expect(400);

      await request(app.getHttpServer()).put('/me/preferences').set(alice).send({ displayCurrency: 'DOGE', locale: 'en-KE' }).expect(400);
      await request(app.getHttpServer()).put('/me/preferences').set(alice).send({ displayCurrency: 'USD', locale: 'xx' }).expect(400);
    });

    it('reports email, 2FA and own sessions', async () => {
      const alice = await asUser(await partyOf('kc-alice'));
      const res = await request(app.getHttpServer()).get('/me/security').set(alice).expect(200);
      expect(res.body).toMatchObject({ emailVerified: true, twoFactorEnabled: true });
      expect(res.body.sessions).toEqual([
        expect.objectContaining({ id: 'sess-alice', ipAddress: '10.0.0.1', clients: ['Portal'] }),
      ]);
    });

    it("404s when revoking another user's session, and revokes the caller's own", async () => {
      const alice = await asUser(await partyOf('kc-alice'));

      await request(app.getHttpServer()).delete('/me/sessions/sess-bob').set(alice).expect(404);
      expect(keycloak.deletedSessions).toEqual([]);

      const res = await request(app.getHttpServer()).delete('/me/sessions/sess-alice').set(alice).expect(200);
      expect(res.body).toEqual({ id: 'sess-alice', revoked: true });
      expect(keycloak.deletedSessions).toEqual(['sess-alice']);
    });
  });
});
