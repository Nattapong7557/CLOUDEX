import request from 'supertest';

import { GoogleReauthRequiredError } from '../../src/integrations/google/googleErrors.js';
import { FakeGoogleDriveApi, FakeGoogleOAuthClient } from '../support/fakeGoogle.js';
import { buildIntegrationContext } from './support/integrationApp.js';
import { createTestDatabase, resetDatabase } from './support/testDatabase.js';

const CALLBACK = '/api/v1/google-accounts/oauth/callback';
let userCounter = 0;

describe('Drive synchronisation', () => {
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
  afterEach(() => container.backgroundTasks.drain());
  afterAll(() => database.close());

  const settle = () => container.backgroundTasks.drain();

  /** A logged-in browser with one linked Google account whose initial sync has finished. */
  async function userWithLinkedAccount({ code = 'good-code', sub = 'google-sub-1' } = {}) {
    userCounter += 1;
    const agent = request.agent(app);
    await agent
      .post('/api/v1/auth/register')
      .send({
        email: `sync${userCounter}@example.com`,
        password: 'correct horse battery staple',
        displayName: 'Sync User',
      })
      .expect(201);
    google.willGrant(code, { profile: { googleSub: sub, email: `${sub}@gmail.com` } });
    const res = await agent.post('/api/v1/google-accounts/connect').send({});
    const state = new URL(res.body.data.authorizationUrl).searchParams.get('state');
    await agent.get(`${CALLBACK}?state=${state}&code=${code}`).expect(303);
    await settle();

    const { body } = await agent.get('/api/v1/google-accounts');
    return { agent, accountId: body.data.accounts[0].id };
  }

  const storedFiles = async (accountId) =>
    (
      await database.query(
        'SELECT google_file_id, name, trashed FROM files WHERE google_account_id = $1 ORDER BY google_file_id',
        [accountId],
      )
    ).rows;

  const runs = async (accountId) =>
    (
      await database.query(
        `SELECT trigger, status, items_changed, error_message FROM sync_runs
         WHERE google_account_id = $1 ORDER BY started_at`,
        [accountId],
      )
    ).rows;

  describe('initial (full) sync', () => {
    it('runs automatically right after an account is linked', async () => {
      drive.addFile({ googleFileId: 'a', name: 'report.pdf' });
      drive.addFile({ googleFileId: 'b', name: 'budget.xlsx' });
      drive.addFile({ googleFileId: 'c', name: 'old.docx', trashed: true });

      const { accountId } = await userWithLinkedAccount();

      expect(await storedFiles(accountId)).toEqual([
        { google_file_id: 'a', name: 'report.pdf', trashed: false },
        { google_file_id: 'b', name: 'budget.xlsx', trashed: false },
        { google_file_id: 'c', name: 'old.docx', trashed: true }, // kept for the Trash page
      ]);
      expect(await runs(accountId)).toEqual([
        { trigger: 'initial', status: 'succeeded', items_changed: 3, error_message: null },
      ]);

      const { rows } = await database.query(
        'SELECT root_folder_id, changes_page_token, last_synced_at FROM google_accounts',
      );
      expect(rows[0].root_folder_id).toBe('root-folder-id');
      expect(rows[0].changes_page_token).toBe('0');
      expect(rows[0].last_synced_at).toBeInstanceOf(Date);
    });
  });

  describe('incremental sync', () => {
    it('applies only what changed since the last bookmark — no full re-listing', async () => {
      drive.addFile({ googleFileId: 'a', name: 'report.pdf' });
      drive.addFile({ googleFileId: 'b', name: 'budget.xlsx' });
      drive.addFile({ googleFileId: 'c', name: 'notes.txt' });
      const { agent, accountId } = await userWithLinkedAccount();

      drive.changeFile('a', { name: 'report-final.pdf' }); // renamed
      drive.changeFile('new', { name: 'slides.pptx' }); // created
      drive.removeFile('b'); // deleted permanently
      drive.changeFile('c', { trashed: true }); // moved to trash

      const res = await agent.post('/api/v1/sync');
      expect(res.status).toBe(202);
      expect(res.body.data.accountIds).toEqual([accountId]);
      await settle();

      expect(await storedFiles(accountId)).toEqual([
        { google_file_id: 'a', name: 'report-final.pdf', trashed: false },
        { google_file_id: 'c', name: 'notes.txt', trashed: true },
        { google_file_id: 'new', name: 'slides.pptx', trashed: false },
      ]);
      expect(drive.calls.fullListings).toBe(1); // only the initial sync listed everything
      expect((await runs(accountId))[1]).toEqual({
        trigger: 'manual',
        status: 'succeeded',
        items_changed: 4,
        error_message: null,
      });
    });

    it('falls back to a full sync when Google rejects the bookmark, and sweeps vanished files', async () => {
      drive.addFile({ googleFileId: 'keep', name: 'keep.pdf' });
      drive.addFile({ googleFileId: 'gone', name: 'gone.pdf' });
      const { agent, accountId } = await userWithLinkedAccount();

      drive.invalidTokens.add('0');
      drive.forgetFile('gone'); // disappeared with no change entry — only a full listing can tell

      await agent.post('/api/v1/sync');
      await settle();

      expect(await storedFiles(accountId)).toEqual([
        { google_file_id: 'keep', name: 'keep.pdf', trashed: false },
      ]);
      expect(drive.calls.fullListings).toBe(2);
      expect((await runs(accountId)).at(-1).status).toBe('succeeded');
    });
  });

  describe('safety', () => {
    it('never runs two syncs of the same account at once — the second is skipped', async () => {
      const { accountId } = await userWithLinkedAccount();
      await database.query('UPDATE google_accounts SET changes_page_token = NULL'); // force full sync
      drive.listingDelayMs = 150;

      const [first, second] = await Promise.all([
        container.syncService.syncAccount(accountId, 'manual'),
        container.syncService.syncAccount(accountId, 'manual'),
      ]);

      expect([first.outcome, second.outcome].sort()).toEqual(['skipped', 'succeeded']);
    });

    it('marks the account "reauth_required" when Google access was revoked, and stops syncing it', async () => {
      const { agent, accountId } = await userWithLinkedAccount();
      drive.failNextWith = new GoogleReauthRequiredError(new Error('invalid_grant'));

      await agent.post('/api/v1/sync');
      await settle();

      expect((await runs(accountId)).at(-1)).toMatchObject({
        status: 'failed',
        error_message: 'GOOGLE_REAUTH_REQUIRED',
      });
      const { rows } = await database.query('SELECT status FROM google_accounts');
      expect(rows[0].status).toBe('reauth_required');

      const retry = await agent.post('/api/v1/sync');
      expect(retry.body.data.accountIds).toEqual([]);
    });

    it('records an unexpected failure without breaking the account', async () => {
      const { agent, accountId } = await userWithLinkedAccount();
      drive.failNextWith = new Error('Drive API 500');

      await agent.post('/api/v1/sync');
      await settle();

      expect((await runs(accountId)).at(-1)).toMatchObject({
        status: 'failed',
        error_message: 'SYNC_FAILED',
      });
      const { rows } = await database.query('SELECT status, last_error FROM google_accounts');
      expect(rows[0]).toEqual({ status: 'active', last_error: 'SYNC_FAILED' });
    });
  });

  describe('GET /sync/status', () => {
    it('reports per-account file counts, last run and recent history', async () => {
      drive.addFile({ googleFileId: 'a' });
      drive.addFile({ googleFileId: 'b' });
      drive.addFile({ googleFileId: 't', trashed: true });
      const { agent, accountId } = await userWithLinkedAccount();

      const res = await agent.get('/api/v1/sync/status');

      expect(res.status).toBe(200);
      expect(res.body.data.accounts).toEqual([
        expect.objectContaining({
          accountId,
          accountStatus: 'active',
          isSyncing: false,
          fileCount: 2, // trashed files are not counted
          lastRun: expect.objectContaining({ trigger: 'initial', status: 'succeeded' }),
        }),
      ]);
      expect(res.body.data.recentRuns).toHaveLength(1);
    });

    it("never reveals another user's accounts or lets them trigger a sync (IDOR)", async () => {
      const owner = await userWithLinkedAccount();
      const stranger = await userWithLinkedAccount({ code: 'other-code', sub: 'google-sub-2' });

      const status = await stranger.agent.get('/api/v1/sync/status');
      expect(status.body.data.accounts.map((a) => a.accountId)).toEqual([stranger.accountId]);

      const res = await stranger.agent.post(`/api/v1/sync/accounts/${owner.accountId}`);
      expect(res.status).toBe(404);
    });

    it('requires login', async () => {
      expect((await request(app).get('/api/v1/sync/status')).status).toBe(401);
      expect((await request(app).post('/api/v1/sync')).status).toBe(401);
    });
  });

  describe('scheduled sync', () => {
    it('syncs only accounts whose interval has elapsed and whose owner allows auto-sync', async () => {
      const due = await userWithLinkedAccount({ code: 'c1', sub: 'sub-due' });
      const fresh = await userWithLinkedAccount({ code: 'c2', sub: 'sub-fresh' });
      const disabled = await userWithLinkedAccount({ code: 'c3', sub: 'sub-off' });

      await database.query(
        `UPDATE google_accounts SET last_synced_at = now() - interval '1 hour' WHERE id = ANY($1)`,
        [[due.accountId, disabled.accountId]],
      );
      await database.query(
        `INSERT INTO user_settings (user_id, auto_sync_interval_minutes)
         SELECT user_id, 0 FROM google_accounts WHERE id = $1`,
        [disabled.accountId],
      );

      const synced = await container.syncService.syncDueAccounts();

      expect(synced).toBe(1);
      expect((await runs(due.accountId)).at(-1).trigger).toBe('scheduled');
      expect((await runs(fresh.accountId)).map((r) => r.trigger)).toEqual(['initial']);
      expect((await runs(disabled.accountId)).map((r) => r.trigger)).toEqual(['initial']);
    });

    it('skips accounts of suspended users', async () => {
      const { accountId } = await userWithLinkedAccount();
      await database.query(`UPDATE google_accounts SET last_synced_at = now() - interval '1 day'`);
      await database.query(`UPDATE users SET status = 'suspended'`);

      expect(await container.syncService.syncDueAccounts()).toBe(0);
      expect(await runs(accountId)).toHaveLength(1);
    });
  });

  it('closes runs left "running" by a crash when the server starts', async () => {
    const { accountId } = await userWithLinkedAccount();
    await database.query(
      `INSERT INTO sync_runs (google_account_id, trigger, status) VALUES ($1, 'manual', 'running')`,
      [accountId],
    );

    await container.startBackgroundJobs();

    expect((await runs(accountId)).at(-1)).toMatchObject({
      status: 'failed',
      error_message: 'INTERRUPTED',
    });
  });
});
