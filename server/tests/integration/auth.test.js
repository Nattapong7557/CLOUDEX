import request from 'supertest';

import { buildIntegrationApp } from './support/integrationApp.js';
import { createTestDatabase, resetDatabase } from './support/testDatabase.js';

const NEW_USER = {
  email: 'Somchai@Example.com',
  password: 'correct horse battery staple',
  displayName: 'Somchai',
};

/** Extracts `name=value` for one cookie from a response's Set-Cookie headers. */
function cookieFrom(res, name) {
  const header = (res.headers['set-cookie'] ?? []).find((c) => c.startsWith(`${name}=`));
  return header?.split(';')[0];
}

describe('Auth API', () => {
  const database = createTestDatabase();
  let app;

  beforeAll(() => {
    app = buildIntegrationApp(database);
  });
  beforeEach(() => resetDatabase(database));
  afterAll(() => database.close());

  const register = (body = NEW_USER) => request(app).post('/api/v1/auth/register').send(body);
  const login = (body) => request(app).post('/api/v1/auth/login').send(body);

  describe('POST /auth/register', () => {
    it('creates a customer, returns the public user and sets hardened session cookies', async () => {
      const res = await register();

      expect(res.status).toBe(201);
      expect(res.body.data.user).toMatchObject({
        email: 'somchai@example.com', // normalised to lower case
        displayName: 'Somchai',
        role: 'customer',
        status: 'active',
      });
      expect(JSON.stringify(res.body)).not.toMatch(/password|hash|token/i);

      const cookies = res.headers['set-cookie'].join('\n');
      expect(cookies).toMatch(/cx_at=[^;]+; Max-Age=900; Path=\/api; .*HttpOnly; SameSite=Strict/);
      expect(cookies).toMatch(/cx_rt=[^;]+; Path=\/api\/v1\/auth; .*HttpOnly; SameSite=Strict/);
      expect(res.headers['cache-control']).toBe('no-store');
    });

    it('rejects a duplicate email (any letter case) with 409 EMAIL_TAKEN', async () => {
      await register();
      const res = await register({ ...NEW_USER, email: 'SOMCHAI@example.com' });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('EMAIL_TAKEN');
    });

    it('rejects a weak password and an invalid email with field-level details', async () => {
      const res = await register({ ...NEW_USER, email: 'not-an-email', password: 'short' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details.map((d) => d.path)).toEqual(
        expect.arrayContaining(['email', 'password']),
      );
    });

    it('rejects mass assignment — a client cannot make itself admin', async () => {
      const res = await register({ ...NEW_USER, role: 'admin' });

      expect(res.status).toBe(400);
      expect(res.body.error.details[0].message).toMatch(/unrecognized key/i);
      const { rows } = await database.query('SELECT count(*)::int AS n FROM users');
      expect(rows[0].n).toBe(0);
    });
  });

  describe('POST /auth/login', () => {
    beforeEach(() => register());

    it('logs in with the right password (email is case-insensitive)', async () => {
      const res = await login({ email: 'SOMCHAI@EXAMPLE.COM', password: NEW_USER.password });

      expect(res.status).toBe(200);
      expect(res.body.data.user.lastLoginAt).not.toBeNull();
      expect(cookieFrom(res, 'cx_at')).toBeDefined();
      expect(cookieFrom(res, 'cx_rt')).toBeDefined();
    });

    it('gives the SAME error for a wrong password and an unknown email (no user enumeration)', async () => {
      const wrongPassword = await login({ email: NEW_USER.email, password: 'wrong password!!' });
      const unknownEmail = await login({ email: 'nobody@example.com', password: 'whatever12345' });

      expect(wrongPassword.status).toBe(401);
      expect(unknownEmail.status).toBe(401);
      expect(wrongPassword.body.error.code).toBe('INVALID_CREDENTIALS');
      expect(unknownEmail.body.error.message).toBe(wrongPassword.body.error.message);
    });

    it('blocks a suspended user with 403 ACCOUNT_SUSPENDED', async () => {
      await database.query(`UPDATE users SET status = 'suspended'`);
      const res = await login({ email: NEW_USER.email, password: NEW_USER.password });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('ACCOUNT_SUSPENDED');
    });
  });

  describe('GET /auth/me', () => {
    it('returns the current user for a valid session', async () => {
      const agent = request.agent(app);
      await agent.post('/api/v1/auth/register').send(NEW_USER);

      const res = await agent.get('/api/v1/auth/me');
      expect(res.status).toBe(200);
      expect(res.body.data.user.email).toBe('somchai@example.com');
    });

    it('returns 401 without a session cookie', async () => {
      const res = await request(app).get('/api/v1/auth/me');
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    });

    it('returns 401 INVALID_TOKEN for a forged access token', async () => {
      const res = await request(app).get('/api/v1/auth/me').set('Cookie', 'cx_at=forged.jwt.value');
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('INVALID_TOKEN');
    });

    it('locks out a user immediately after suspension, even with a valid token', async () => {
      const agent = request.agent(app);
      await agent.post('/api/v1/auth/register').send(NEW_USER);
      await database.query(`UPDATE users SET status = 'suspended'`);

      const res = await agent.get('/api/v1/auth/me');
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('ACCOUNT_SUSPENDED');
    });
  });

  describe('POST /auth/refresh — rotation and reuse detection', () => {
    it('issues a NEW refresh token and the new one works', async () => {
      const first = await register();
      const rt1 = cookieFrom(first, 'cx_rt');

      const second = await request(app).post('/api/v1/auth/refresh').set('Cookie', rt1);
      const rt2 = cookieFrom(second, 'cx_rt');
      expect(second.status).toBe(200);
      expect(rt2).toBeDefined();
      expect(rt2).not.toBe(rt1);

      const third = await request(app).post('/api/v1/auth/refresh').set('Cookie', rt2);
      expect(third.status).toBe(200);
    });

    it('replaying a retired token (after the grace window) revokes the whole session', async () => {
      const first = await register();
      const rt1 = cookieFrom(first, 'cx_rt');
      const second = await request(app).post('/api/v1/auth/refresh').set('Cookie', rt1);
      const rt2 = cookieFrom(second, 'cx_rt');
      // Pretend rt1 was retired a minute ago — well outside the 30 s concurrency grace window.
      await database.query(
        `UPDATE refresh_tokens SET revoked_at = now() - interval '1 minute' WHERE replaced_by_id IS NOT NULL`,
      );

      const replay = await request(app).post('/api/v1/auth/refresh').set('Cookie', rt1);
      expect(replay.status).toBe(401);
      expect(replay.body.error.code).toBe('REFRESH_TOKEN_REUSED');

      // The legitimate newer token is now dead too — the attacker's copy is useless.
      const legit = await request(app).post('/api/v1/auth/refresh').set('Cookie', rt2);
      expect(legit.status).toBe(401);
    });

    it('treats a replay within the grace window as a harmless concurrent refresh', async () => {
      const first = await register();
      const rt1 = cookieFrom(first, 'cx_rt');
      const second = await request(app).post('/api/v1/auth/refresh').set('Cookie', rt1);
      const rt2 = cookieFrom(second, 'cx_rt');

      const racing = await request(app).post('/api/v1/auth/refresh').set('Cookie', rt1);
      expect(racing.status).toBe(401);
      expect(racing.body.error.code).toBe('REFRESH_TOKEN_ROTATED');
      expect(racing.headers['set-cookie']).toBeUndefined(); // keeps the fresh cookies

      const stillValid = await request(app).post('/api/v1/auth/refresh').set('Cookie', rt2);
      expect(stillValid.status).toBe(200);
    });

    it('rejects an expired session with 401 SESSION_EXPIRED and clears cookies', async () => {
      const first = await register();
      await database.query(`UPDATE refresh_tokens SET expires_at = now() - interval '1 second'`);

      const res = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', cookieFrom(first, 'cx_rt'));
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('SESSION_EXPIRED');
      expect(res.headers['set-cookie'].join('\n')).toMatch(/cx_rt=;/);
    });

    it('rejects a missing or unknown refresh token', async () => {
      const missing = await request(app).post('/api/v1/auth/refresh');
      const unknown = await request(app).post('/api/v1/auth/refresh').set('Cookie', 'cx_rt=nope');

      expect(missing.body.error.code).toBe('REFRESH_TOKEN_MISSING');
      expect(unknown.body.error.code).toBe('INVALID_REFRESH_TOKEN');
    });

    it('stores only a hash of the refresh token in the database', async () => {
      const res = await register();
      const raw = cookieFrom(res, 'cx_rt').split('=')[1];

      const { rows } = await database.query('SELECT token_hash FROM refresh_tokens');
      expect(rows[0].token_hash).toMatch(/^[0-9a-f]{64}$/);
      expect(rows[0].token_hash).not.toBe(raw);
    });
  });

  describe('POST /auth/logout', () => {
    it('revokes the session server-side and clears both cookies', async () => {
      const first = await register();
      const rt = cookieFrom(first, 'cx_rt');

      const res = await request(app).post('/api/v1/auth/logout').set('Cookie', rt);
      expect(res.status).toBe(204);
      expect(res.headers['set-cookie'].join('\n')).toMatch(/cx_at=;.*\n?.*cx_rt=;/s);

      const reuse = await request(app).post('/api/v1/auth/refresh').set('Cookie', rt);
      expect(reuse.status).toBe(401);
    });

    it('is idempotent without a session', async () => {
      const res = await request(app).post('/api/v1/auth/logout');
      expect(res.status).toBe(204);
    });
  });

  describe('rate limiting', () => {
    it('returns 429 after 10 failed logins from the same IP', async () => {
      const limitedApp = buildIntegrationApp(database, { RATE_LIMIT_ENABLED: 'true' });
      // A different email each time, so only the per-IP limit can be what blocks.
      const attempt = (i) =>
        request(limitedApp)
          .post('/api/v1/auth/login')
          .send({ email: `x${i}@example.com`, password: 'wrong-password' });

      for (let i = 0; i < 10; i += 1) {
        expect((await attempt(i)).status).toBe(401);
      }
      const blocked = await attempt(10);
      expect(blocked.status).toBe(429);
      expect(blocked.body.error.code).toBe('TOO_MANY_REQUESTS');
      expect(blocked.headers['ratelimit-policy']).toBeDefined();
    });

    it('returns 429 after 8 failed logins against one account, but other accounts still work', async () => {
      const limitedApp = buildIntegrationApp(database, { RATE_LIMIT_ENABLED: 'true' });
      const attempt = (email) =>
        request(limitedApp).post('/api/v1/auth/login').send({ email, password: 'wrong-password' });

      for (let i = 0; i < 8; i += 1) {
        // Changing the letter case must not dodge the limit — the key is the normalised email.
        expect((await attempt(i % 2 ? 'victim@example.com' : 'VICTIM@example.com')).status).toBe(
          401,
        );
      }
      expect((await attempt('victim@example.com')).status).toBe(429);
      // The 10th request from this IP, for another account: the per-IP limit is not reached yet.
      expect((await attempt('someone-else@example.com')).status).toBe(401);
    });
  });
});
