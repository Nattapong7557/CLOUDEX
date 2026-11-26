import request from 'supertest';

import {
  FakeGoogleDriveApi,
  FakeGoogleOAuthClient,
  WITHOUT_DRIVE_SCOPE,
} from '../support/fakeGoogle.js';
import { buildIntegrationContext } from './support/integrationApp.js';
import { createTestDatabase, resetDatabase } from './support/testDatabase.js';

const APP = 'http://localhost:5173';
const CALLBACK = '/api/v1/google-accounts/oauth/callback';

let counter = 0;
const newUser = () => {
  counter += 1;
  return {
    email: `user${counter}@example.com`,
    password: 'correct horse battery staple',
    displayName: `User ${counter}`,
  };
};

describe('Google Accounts API', () => {
  const database = createTestDatabase();
  let google;
  let drive;
  let app;
  let container;

  beforeEach(async () => {
    await resetDatabase(database);
    google = new FakeGoogleOAuthClient();
    drive = new FakeGoogleDriveApi();
    ({ app, container } = buildIntegrationContext(
      database,
      {},
      { googleOAuthClient: google, googleDriveApi: drive },
    ));
  });
  // Linking an account starts a background sync — let it finish before the next test wipes the DB.
  afterEach(() => container.backgroundTasks.drain());
  afterAll(() => database.close());

  /** Registers a user and returns a cookie-keeping agent (= one browser). */
  async function loggedInBrowser() {
    const agent = request.agent(app);
    await agent.post('/api/v1/auth/register').send(newUser()).expect(201);
    return agent;
  }

  /** Starts the connect flow and returns the `state` Google would echo back. */
  async function startConnect(agent, body = {}) {
    const res = await agent.post('/api/v1/google-accounts/connect').send(body).expect(200);
    const state = new URL(res.body.data.authorizationUrl).searchParams.get('state');
    return { res, state };
  }

  async function connectAccount(agent, code = 'good-code', grantOverrides = {}) {
    google.willGrant(code, grantOverrides);
    const { state } = await startConnect(agent);
    return agent.get(`${CALLBACK}?state=${state}&code=${code}`);
  }

  describe('POST /google-accounts/connect', () => {
    it('returns a Google consent URL with state + PKCE and binds the flow to this browser', async () => {
      const agent = await loggedInBrowser();
      const { res, state } = await startConnect(agent);

      const url = new URL(res.body.data.authorizationUrl);
      expect(url.origin).toBe('https://accounts.google.com');
      expect(url.searchParams.get('code_challenge_method')).toBe('S256');
      expect(state).toMatch(/^[\w-]{43}$/);

      const cookie = res.headers['set-cookie'].find((c) => c.startsWith('cx_oauth='));
      expect(cookie).toMatch(/Path=\/api\/v1\/google-accounts\/oauth; .*HttpOnly; SameSite=Lax/);

      const { rows } = await database.query('SELECT state_hash, code_verifier FROM oauth_states');
      expect(rows[0].state_hash).not.toBe(state); // only a hash is stored
      expect(rows[0].code_verifier).toBe('verifier-1');
    });

    it('requires login', async () => {
      const res = await request(app).post('/api/v1/google-accounts/connect').send({});
      expect(res.status).toBe(401);
    });
  });

  describe('GET /google-accounts/oauth/callback', () => {
    it('links the account, stores tokens ENCRYPTED and redirects back to /drives', async () => {
      const agent = await loggedInBrowser();
      const res = await connectAccount(agent);

      expect(res.status).toBe(303);
      expect(res.headers.location).toBe(`${APP}/drives?connect=success`);
      expect(google.exchanges[0]).toEqual({ code: 'good-code', codeVerifier: 'verifier-1' });

      const { rows } = await database.query(
        'SELECT email, access_token_enc, refresh_token_enc, quota_limit_bytes FROM google_accounts',
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].email).toBe('drive.one@gmail.com');
      expect(rows[0].refresh_token_enc).toMatch(/^v1\./);
      expect(rows[0].refresh_token_enc).not.toContain('refresh-good-code');
      expect(rows[0].access_token_enc).not.toContain('access-good-code');
      expect(rows[0].quota_limit_bytes).toBe(15 * 1024 ** 3);
    });

    it('blocks OAuth CSRF: a callback from a browser that did not start the flow fails', async () => {
      const attacker = await loggedInBrowser();
      google.willGrant('victim-code');
      const { state } = await startConnect(attacker);

      // The victim's browser follows the attacker's link — it has no cx_oauth cookie.
      const res = await request(app).get(`${CALLBACK}?state=${state}&code=victim-code`);

      expect(res.headers.location).toBe(`${APP}/drives?connect=error&reason=STATE_MISMATCH`);
      const { rows } = await database.query('SELECT count(*)::int AS n FROM google_accounts');
      expect(rows[0].n).toBe(0);
    });

    it('accepts each state only once', async () => {
      const agent = await loggedInBrowser();
      google.willGrant('good-code');
      const { state } = await startConnect(agent);
      await agent.get(`${CALLBACK}?state=${state}&code=good-code`);

      const replay = await request(app)
        .get(`${CALLBACK}?state=${state}&code=good-code`)
        .set('Cookie', `cx_oauth=${state}`);

      expect(replay.headers.location).toContain('reason=STATE_INVALID');
    });

    it('rejects an expired flow', async () => {
      const agent = await loggedInBrowser();
      google.willGrant('good-code');
      const { state } = await startConnect(agent);
      await database.query(`UPDATE oauth_states SET expires_at = now() - interval '1 second'`);

      const res = await agent.get(`${CALLBACK}?state=${state}&code=good-code`);
      expect(res.headers.location).toContain('reason=STATE_EXPIRED');
    });

    it('reports a cancelled consent screen as ACCESS_DENIED', async () => {
      const agent = await loggedInBrowser();
      const { state } = await startConnect(agent);

      const res = await agent.get(`${CALLBACK}?state=${state}&error=access_denied`);
      expect(res.headers.location).toContain('reason=ACCESS_DENIED');
    });

    it('refuses — and revokes — a grant where the user unticked Drive access', async () => {
      const agent = await loggedInBrowser();
      const res = await connectAccount(agent, 'partial-code', { scopes: WITHOUT_DRIVE_SCOPE });

      expect(res.headers.location).toContain('reason=DRIVE_PERMISSION_DENIED');
      expect(google.revoked).toEqual(['refresh-partial-code']);
      const { rows } = await database.query('SELECT count(*)::int AS n FROM google_accounts');
      expect(rows[0].n).toBe(0);
    });

    it('reports a code Google rejects as CODE_EXCHANGE_FAILED', async () => {
      const agent = await loggedInBrowser();
      const { state } = await startConnect(agent);

      const res = await agent.get(`${CALLBACK}?state=${state}&code=unknown-code`);
      expect(res.headers.location).toContain('reason=CODE_EXCHANGE_FAILED');
    });

    it('turns malformed input into a redirect, never a raw error page', async () => {
      const res = await request(app).get(`${CALLBACK}?state=${'x'.repeat(5000)}`);
      expect(res.status).toBe(303);
      expect(res.headers.location).toContain('reason=STATE_MISMATCH');
    });

    it('reconnecting the same Google account updates it instead of duplicating it', async () => {
      const agent = await loggedInBrowser();
      await connectAccount(agent, 'first-code');
      await database.query(`UPDATE google_accounts SET status = 'reauth_required'`);

      await connectAccount(agent, 'second-code');

      const { rows } = await database.query('SELECT status FROM google_accounts');
      expect(rows).toEqual([{ status: 'active' }]);
    });

    it('links several different Google accounts to one user', async () => {
      const agent = await loggedInBrowser();
      await connectAccount(agent, 'code-a');
      await connectAccount(agent, 'code-b', {
        profile: { googleSub: 'google-sub-2', email: 'drive.two@gmail.com' },
      });

      const res = await agent.get('/api/v1/google-accounts');
      expect(res.body.data.accounts.map((a) => a.email)).toEqual([
        'drive.one@gmail.com',
        'drive.two@gmail.com',
      ]);
    });
  });

  describe('GET /google-accounts', () => {
    it('lists accounts with quota and status but never any token', async () => {
      const agent = await loggedInBrowser();
      await connectAccount(agent);

      const res = await agent.get('/api/v1/google-accounts');

      expect(res.status).toBe(200);
      expect(res.body.data.accounts[0]).toMatchObject({
        email: 'drive.one@gmail.com',
        status: 'active',
        quota: { scope: 'personal', usedBytes: 5 * 1024 ** 3, limitBytes: 15 * 1024 ** 3 },
      });
      expect(JSON.stringify(res.body)).not.toMatch(/token|refresh|access-/i);
    });

    it("shows a Workspace's shared pool as the user's own Drive usage — not the whole university's", async () => {
      drive.quota = {
        usageBytes: 209 * 1024 ** 4,
        usageInDriveBytes: 3 * 1024 ** 3,
        limitBytes: 243 * 1024 ** 4,
      };
      const agent = await loggedInBrowser();
      await connectAccount(agent);

      const res = await agent.get('/api/v1/google-accounts');
      expect(res.body.data.accounts[0].quota).toEqual({
        scope: 'organization',
        usedBytes: 3 * 1024 ** 3,
        limitBytes: null,
      });
    });

    it('reconnecting replaces ALL quota figures (no stale organization limit left behind)', async () => {
      drive.quota = {
        usageBytes: 209 * 1024 ** 4,
        usageInDriveBytes: 0,
        limitBytes: 243 * 1024 ** 4,
      };
      const agent = await loggedInBrowser();
      await connectAccount(agent, 'first-code');
      // Simulate a row saved before quota scopes existed: organization-wide numbers, no scope.
      await database.query(
        `UPDATE google_accounts SET quota_scope = NULL, quota_limit_bytes = 243 * 1024::bigint ^ 4`,
      );

      await connectAccount(agent, 'second-code');

      const res = await agent.get('/api/v1/google-accounts');
      expect(res.body.data.accounts[0].quota).toEqual({
        scope: 'organization',
        usedBytes: 0,
        limitBytes: null,
      });
    });

    it("never shows another user's accounts", async () => {
      const owner = await loggedInBrowser();
      await connectAccount(owner);
      const stranger = await loggedInBrowser();

      const res = await stranger.get('/api/v1/google-accounts');
      expect(res.body.data.accounts).toEqual([]);
    });
  });

  describe('DELETE /google-accounts/:id', () => {
    it('revokes the grant at Google and removes the account', async () => {
      const agent = await loggedInBrowser();
      await connectAccount(agent);
      const { body } = await agent.get('/api/v1/google-accounts');
      const id = body.data.accounts[0].id;

      const res = await agent.delete(`/api/v1/google-accounts/${id}`);

      expect(res.status).toBe(204);
      expect(google.revoked).toEqual(['refresh-good-code']);
      const after = await agent.get('/api/v1/google-accounts');
      expect(after.body.data.accounts).toEqual([]);
    });

    it("returns 404 for someone else's account (IDOR) and leaves it untouched", async () => {
      const owner = await loggedInBrowser();
      await connectAccount(owner);
      const { body } = await owner.get('/api/v1/google-accounts');
      const victimAccountId = body.data.accounts[0].id;

      const attacker = await loggedInBrowser();
      const res = await attacker.delete(`/api/v1/google-accounts/${victimAccountId}`);

      expect(res.status).toBe(404);
      const still = await owner.get('/api/v1/google-accounts');
      expect(still.body.data.accounts).toHaveLength(1);
    });

    it('rejects a malformed id with 400', async () => {
      const agent = await loggedInBrowser();
      const res = await agent.delete('/api/v1/google-accounts/not-a-uuid');
      expect(res.status).toBe(400);
    });
  });
});
