import request from 'supertest';

import { GoogleReauthRequiredError } from '../../src/integrations/google/googleErrors.js';
import { FakeGoogleDriveApi, FakeGoogleOAuthClient } from '../support/fakeGoogle.js';
import { buildIntegrationContext } from './support/integrationApp.js';
import { registerAndLinkAccount } from './support/scenario.js';
import { createTestDatabase, resetDatabase } from './support/testDatabase.js';

const GIB = 1024 ** 3;
const PASSWORD = 'correct horse battery staple';

describe('Settings, profile, password, notifications, audit log, dashboard', () => {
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

  const settle = () => ctx.container.backgroundTasks.drain();
  const notifications = async (agent) => (await agent.get('/api/v1/notifications')).body.data;
  const auditActions = async () =>
    (await database.query('SELECT action FROM activity_logs ORDER BY id')).rows.map(
      (r) => r.action,
    );

  describe('GET/PATCH /me/settings', () => {
    it('returns defaults until changed, then merges partial updates', async () => {
      const { agent } = await registerAndLinkAccount(ctx);

      const initial = await agent.get('/api/v1/me/settings');
      expect(initial.body.data.settings).toEqual({
        autoSyncIntervalMinutes: 15,
        notificationPrefs: {
          sync_failed: true,
          reauth_required: true,
          upload_succeeded: true,
          upload_failed: true,
          storage_almost_full: true,
        },
      });

      await agent
        .patch('/api/v1/me/settings')
        .send({ notificationPrefs: { upload_succeeded: false } });
      const updated = await agent
        .patch('/api/v1/me/settings')
        .send({ autoSyncIntervalMinutes: 60 });

      expect(updated.body.data.settings.autoSyncIntervalMinutes).toBe(60);
      expect(updated.body.data.settings.notificationPrefs).toMatchObject({
        upload_succeeded: false, // earlier change kept
        sync_failed: true,
      });
    });

    it.each([
      [{ autoSyncIntervalMinutes: 7 }],
      [{ notificationPrefs: { unknown_type: true } }],
      [{ notificationPrefs: { sync_failed: 'yes' } }],
      [{ theme: 'dark' }],
    ])('rejects %p', async (body) => {
      const { agent } = await registerAndLinkAccount(ctx);
      expect((await agent.patch('/api/v1/me/settings').send(body)).status).toBe(400);
    });
  });

  describe('PATCH /me/profile', () => {
    it('changes the display name', async () => {
      const { agent } = await registerAndLinkAccount(ctx);
      const res = await agent.patch('/api/v1/me/profile').send({ displayName: '  สมชาย ใจดี ' });
      expect(res.body.data.user.displayName).toBe('สมชาย ใจดี');
    });
  });

  describe('POST /auth/password', () => {
    it('requires the current password, then ends every OTHER session', async () => {
      const { agent } = await registerAndLinkAccount(ctx);
      const email = (await agent.get('/api/v1/auth/me')).body.data.user.email;
      const otherDevice = request.agent(ctx.app);
      await otherDevice.post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(200);

      const wrong = await agent
        .post('/api/v1/auth/password')
        .send({ currentPassword: 'not my password', newPassword: 'a brand new passphrase' });
      expect(wrong.status).toBe(400);
      expect(wrong.body.error.code).toBe('CURRENT_PASSWORD_INCORRECT');

      const ok = await agent
        .post('/api/v1/auth/password')
        .send({ currentPassword: PASSWORD, newPassword: 'a brand new passphrase' });
      expect(ok.status).toBe(200);

      // This browser keeps working with its fresh session…
      expect((await agent.post('/api/v1/auth/refresh')).status).toBe(200);
      // …the other device's session is gone…
      expect((await otherDevice.post('/api/v1/auth/refresh')).status).toBe(401);
      // …and only the new password works.
      const oldLogin = await request(ctx.app)
        .post('/api/v1/auth/login')
        .send({ email, password: PASSWORD });
      expect(oldLogin.status).toBe(401);
    });

    it('rejects reusing the same password and weak new passwords', async () => {
      const { agent } = await registerAndLinkAccount(ctx);
      const same = await agent
        .post('/api/v1/auth/password')
        .send({ currentPassword: PASSWORD, newPassword: PASSWORD });
      expect(same.body.error.code).toBe('PASSWORD_UNCHANGED');

      const weak = await agent
        .post('/api/v1/auth/password')
        .send({ currentPassword: PASSWORD, newPassword: 'short' });
      expect(weak.status).toBe(400);
    });
  });

  describe('notifications', () => {
    it('tells the user once when an account needs reconnecting', async () => {
      const { agent } = await registerAndLinkAccount(ctx);
      drive.failNextWith = new GoogleReauthRequiredError(new Error('invalid_grant'));
      await agent.post('/api/v1/sync');
      await settle();

      const { items, unreadCount } = await notifications(agent);
      expect(unreadCount).toBe(1);
      expect(items[0]).toMatchObject({
        type: 'reauth_required',
        title: 'ต้องเชื่อมบัญชี Google ใหม่',
        link: '/drives',
        read: false,
      });
    });

    it('warns about a nearly full PERSONAL Drive — once per day, not on every sync', async () => {
      drive.quota = { usageBytes: 14 * GIB, usageInDriveBytes: 10 * GIB, limitBytes: 15 * GIB };
      const { agent } = await registerAndLinkAccount(ctx); // initial sync → first warning
      await agent.post('/api/v1/sync');
      await settle(); // second sync → silenced

      const { items } = await notifications(agent);
      expect(items.filter((n) => n.type === 'storage_almost_full')).toHaveLength(1);
      expect(items[0].body).toContain('93%');
    });

    it("never warns about an organization's shared pool", async () => {
      drive.quota = {
        usageBytes: 240 * 1024 ** 4,
        usageInDriveBytes: GIB,
        limitBytes: 243 * 1024 ** 4,
      };
      const { agent } = await registerAndLinkAccount(ctx);
      expect((await notifications(agent)).items).toEqual([]);
    });

    it('notifies about uploads, respecting the user preference', async () => {
      const { agent, accountId } = await registerAndLinkAccount(ctx);
      const upload = (name) =>
        agent
          .post('/api/v1/files')
          .field('accountId', accountId)
          .attach('file', Buffer.from('x'), name);

      await upload('first.txt');
      await agent
        .patch('/api/v1/me/settings')
        .send({ notificationPrefs: { upload_succeeded: false } });
      await upload('second.txt');

      const { items } = await notifications(agent);
      expect(items.map((n) => n.body)).toEqual(['first.txt → google-sub-1@gmail.com']);
    });

    it('marks one or all as read, and only the owner can', async () => {
      const { agent } = await registerAndLinkAccount(ctx);
      drive.failNextWith = new Error('boom');
      await agent.post('/api/v1/sync');
      await settle();
      const [first] = (await notifications(agent)).items;

      const stranger = await registerAndLinkAccount(ctx, { code: 's', sub: 'sub-s' });
      expect((await stranger.agent.post(`/api/v1/notifications/${first.id}/read`)).status).toBe(
        404,
      );

      expect((await agent.post(`/api/v1/notifications/${first.id}/read`)).status).toBe(204);
      expect((await notifications(agent)).unreadCount).toBe(0);
      await agent.post('/api/v1/notifications/read-all').expect(204);
    });
  });

  describe('activity log', () => {
    it('records actions with ids only — never file names or the attempted email', async () => {
      const { agent, accountId } = await registerAndLinkAccount(ctx);
      await request(ctx.app)
        .post('/api/v1/auth/login')
        .send({ email: 'someone-else@example.com', password: 'wrong password!' });
      const up = await agent
        .post('/api/v1/files')
        .field('accountId', accountId)
        .attach('file', Buffer.from('x'), 'ข้อมูลลับมาก.txt');
      await agent.patch(`/api/v1/files/${up.body.data.file.id}`).send({ name: 'secret-plan.txt' });
      await settle();

      expect(await auditActions()).toEqual([
        'auth.register',
        'drive.connected',
        'auth.login_failed',
        'file.uploaded',
        'file.updated',
      ]);

      const { rows } = await database.query('SELECT metadata::text AS m FROM activity_logs');
      const everything = rows.map((r) => r.m).join(' ');
      expect(everything).not.toMatch(/ข้อมูลลับ|secret-plan|someone-else/);
      expect(everything).toContain('"renamed": true');
    });
  });

  describe('GET /dashboard/summary', () => {
    it('summarises files by category plus totals and recent files', async () => {
      drive.addFile({
        googleFileId: 'd',
        name: 'Docs',
        mimeType: 'application/vnd.google-apps.folder',
        sizeBytes: null,
      });
      drive.addFile({
        googleFileId: 'a',
        name: 'a.pdf',
        sizeBytes: 100,
        modifiedTime: '2026-11-25T00:00:00Z',
      });
      drive.addFile({
        googleFileId: 'b',
        name: 'b.pdf',
        sizeBytes: 50,
        modifiedTime: '2026-11-24T00:00:00Z',
      });
      drive.addFile({ googleFileId: 'c', name: 'c.png', mimeType: 'image/png', sizeBytes: 10 });
      drive.addFile({ googleFileId: 't', name: 't.pdf', trashed: true });
      const { agent } = await registerAndLinkAccount(ctx);

      const res = await agent.get('/api/v1/dashboard/summary');

      expect(res.status).toBe(200);
      expect(res.body.data.totals).toMatchObject({
        files: 3,
        folders: 1,
        trashed: 1,
        accounts: 1,
        accountsNeedingAttention: 0,
        storedBytes: 160,
      });
      expect(res.body.data.byCategory).toEqual({
        folder: { count: 1, bytes: 0 },
        pdf: { count: 2, bytes: 150 },
        image: { count: 1, bytes: 10 },
      });
      expect(res.body.data.recentFiles.map((f) => f.name)).toEqual(['a.pdf', 'b.pdf', 'c.png']);
    });
  });
});
