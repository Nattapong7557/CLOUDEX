import request from 'supertest';

import { FakeGoogleDriveApi, FakeGoogleOAuthClient } from '../support/fakeGoogle.js';
import { buildIntegrationContext } from './support/integrationApp.js';
import { registerAndLinkAccount } from './support/scenario.js';
import { createTestDatabase, resetDatabase } from './support/testDatabase.js';

const PASSWORD = 'correct horse battery staple';
let counter = 0;

describe('Admin API', () => {
  const database = createTestDatabase();
  let ctx;
  let drive;

  beforeEach(async () => {
    await resetDatabase(database);
    drive = new FakeGoogleDriveApi();
    const google = new FakeGoogleOAuthClient();
    ctx = {
      ...buildIntegrationContext(
        database,
        {},
        { googleOAuthClient: google, googleDriveApi: drive },
      ),
      google,
    };
  });
  afterEach(() => ctx.container.backgroundTasks.drain());
  afterAll(() => database.close());

  /** Registers a user and returns a logged-in agent plus the user's id. */
  async function newUser({ admin = false } = {}) {
    counter += 1;
    const email = `person${counter}@example.com`;
    const agent = request.agent(ctx.app);
    const res = await agent
      .post('/api/v1/auth/register')
      .send({ email, password: PASSWORD, displayName: `Person ${counter}` })
      .expect(201);
    const id = res.body.data.user.id;
    if (admin) await database.query(`UPDATE users SET role = 'admin' WHERE id = $1`, [id]);
    return { agent, id, email };
  }

  describe('access control', () => {
    it.each([
      ['get', '/api/v1/admin/stats'],
      ['get', '/api/v1/admin/users'],
      ['get', '/api/v1/admin/activity'],
      ['patch', '/api/v1/admin/users/00000000-0000-0000-0000-000000000000'],
      ['delete', '/api/v1/admin/users/00000000-0000-0000-0000-000000000000'],
    ])('a customer gets 403 on %s %s', async (method, url) => {
      const customer = await newUser();
      const res = await customer.agent[method](url).send({ status: 'suspended' });
      expect(res.status).toBe(403);
    });

    it('anonymous visitors get 401', async () => {
      expect((await request(ctx.app).get('/api/v1/admin/stats')).status).toBe(401);
    });
  });

  it('shows system-wide counts', async () => {
    const admin = await newUser({ admin: true });
    drive.addFile({ googleFileId: 'a' });
    await registerAndLinkAccount(ctx);

    const res = await admin.agent.get('/api/v1/admin/stats');

    expect(res.status).toBe(200);
    expect(res.body.data.stats).toMatchObject({
      users: { total: 2, suspended: 0, admins: 1 },
      driveAccounts: { total: 1, needingReconnect: 0 },
      files: { total: 1 },
    });
  });

  describe('users', () => {
    it('lists and searches users', async () => {
      const admin = await newUser({ admin: true });
      const target = await newUser();

      const all = await admin.agent.get('/api/v1/admin/users');
      expect(all.body.data.items).toHaveLength(2);

      const found = await admin.agent.get('/api/v1/admin/users').query({ q: target.email });
      expect(found.body.data.items.map((u) => u.id)).toEqual([target.id]);

      const admins = await admin.agent.get('/api/v1/admin/users').query({ role: 'admin' });
      expect(admins.body.data.items.map((u) => u.id)).toEqual([admin.id]);
    });

    it("shows a user's linked Drive ADDRESSES and counts — never their files", async () => {
      const admin = await newUser({ admin: true });
      drive.addFile({ googleFileId: 'secret', name: 'แผนลับของบริษัท.pdf' });
      const owner = await registerAndLinkAccount(ctx);
      const ownerId = (await owner.agent.get('/api/v1/auth/me')).body.data.user.id;

      const res = await admin.agent.get(`/api/v1/admin/users/${ownerId}`);

      expect(res.status).toBe(200);
      expect(res.body.data.driveAccounts).toEqual([
        expect.objectContaining({
          email: 'google-sub-1@gmail.com',
          status: 'active',
          fileCount: 1,
        }),
      ]);
      expect(JSON.stringify(res.body)).not.toMatch(/แผนลับ|secret|token/i);
    });

    it('suspending a user locks them out immediately — session and refresh token', async () => {
      const admin = await newUser({ admin: true });
      const target = await newUser();

      const res = await admin.agent
        .patch(`/api/v1/admin/users/${target.id}`)
        .send({ status: 'suspended' });

      expect(res.status).toBe(200);
      expect(res.body.data.user.status).toBe('suspended');
      expect((await target.agent.get('/api/v1/auth/me')).status).toBe(403);
      expect((await target.agent.post('/api/v1/auth/refresh')).status).toBe(401);

      await admin.agent.patch(`/api/v1/admin/users/${target.id}`).send({ status: 'active' });
      const login = await request(ctx.app)
        .post('/api/v1/auth/login')
        .send({ email: target.email, password: PASSWORD });
      expect(login.status).toBe(200);
    });

    it('promotes a customer to admin', async () => {
      const admin = await newUser({ admin: true });
      const target = await newUser();

      await admin.agent
        .patch(`/api/v1/admin/users/${target.id}`)
        .send({ role: 'admin' })
        .expect(200);

      expect((await target.agent.get('/api/v1/admin/stats')).status).toBe(200);
    });

    it('an admin cannot change or delete themselves', async () => {
      const admin = await newUser({ admin: true });

      const patch = await admin.agent
        .patch(`/api/v1/admin/users/${admin.id}`)
        .send({ role: 'customer' });
      const del = await admin.agent.delete(`/api/v1/admin/users/${admin.id}`);

      expect(patch.body.error.code).toBe('CANNOT_MODIFY_SELF');
      expect(del.body.error.code).toBe('CANNOT_MODIFY_SELF');
    });

    it('a demoted admin loses admin access at once', async () => {
      const first = await newUser({ admin: true });
      const second = await newUser({ admin: true });

      await first.agent
        .patch(`/api/v1/admin/users/${second.id}`)
        .send({ role: 'customer' })
        .expect(200);

      // No retaliation possible: the role is re-read from the DB on every request.
      const res = await second.agent
        .patch(`/api/v1/admin/users/${first.id}`)
        .send({ role: 'customer' });
      expect(res.status).toBe(403);
    });

    it('deleting a user revokes their Google grants and removes their data', async () => {
      const admin = await newUser({ admin: true });
      drive.addFile({ googleFileId: 'x' });
      const owner = await registerAndLinkAccount(ctx);
      const ownerId = (await owner.agent.get('/api/v1/auth/me')).body.data.user.id;

      const res = await admin.agent.delete(`/api/v1/admin/users/${ownerId}`);

      expect(res.status).toBe(204);
      expect(ctx.google.revoked).toContain('refresh-good-code');
      const left = await database.query(
        'SELECT (SELECT count(*) FROM google_accounts)::int AS accounts, (SELECT count(*) FROM files)::int AS files',
      );
      expect(left.rows[0]).toEqual({ accounts: 0, files: 0 });
      expect((await owner.agent.get('/api/v1/auth/me')).status).toBe(401);
    });
  });

  describe('activity log', () => {
    it('lists entries newest first, filterable by user and action, with admin actions audited', async () => {
      const admin = await newUser({ admin: true });
      const target = await newUser();
      await admin.agent.patch(`/api/v1/admin/users/${target.id}`).send({ status: 'suspended' });
      await ctx.container.backgroundTasks.drain();

      const all = await admin.agent.get('/api/v1/admin/activity');
      expect(all.body.data.items[0]).toMatchObject({
        action: 'admin.user_updated',
        userId: admin.id,
        userEmail: admin.email,
        targetId: target.id,
        metadata: { status: 'suspended' },
      });

      const byUser = await admin.agent.get('/api/v1/admin/activity').query({ userId: target.id });
      expect(byUser.body.data.items.map((e) => e.action)).toEqual(['auth.register']);

      const byAction = await admin.agent
        .get('/api/v1/admin/activity')
        .query({ action: 'auth.register' });
      expect(byAction.body.data.items).toHaveLength(2);
    });

    it('pages through entries with a cursor', async () => {
      const admin = await newUser({ admin: true });
      for (let i = 0; i < 4; i += 1) await newUser();
      await ctx.container.backgroundTasks.drain();

      const first = await admin.agent.get('/api/v1/admin/activity').query({ limit: 3 });
      const second = await admin.agent
        .get('/api/v1/admin/activity')
        .query({ limit: 3, cursor: first.body.data.nextCursor });

      const ids = [...first.body.data.items, ...second.body.data.items].map((e) => e.id);
      expect(new Set(ids).size).toBe(5);
      expect(second.body.data.nextCursor).toBeNull();
    });
  });
});
