import pino from 'pino';

import { createRetentionCleanup } from '../../src/db/maintenance.js';
import { createTestDatabase, resetDatabase } from './support/testDatabase.js';

/**
 * Each table gets one row that is past its retention period and one that is not. After cleanup,
 * exactly the old ones must be gone — deleting too little leaks data, deleting too much loses it.
 */
describe('Retention cleanup', () => {
  const database = createTestDatabase();
  const cleanup = createRetentionCleanup({ database, logger: pino({ level: 'silent' }) });
  let userId;
  let accountId;

  beforeEach(async () => {
    await resetDatabase(database);
    ({
      rows: [{ id: userId }],
    } = await database.query(
      `INSERT INTO users (email, password_hash, display_name)
       VALUES ('retention@example.com', 'x', 'Retention') RETURNING id`,
    ));
    ({
      rows: [{ id: accountId }],
    } = await database.query(
      `INSERT INTO google_accounts (user_id, google_sub, email, refresh_token_enc)
       VALUES ($1, 'sub-r', 'r@gmail.com', 'enc') RETURNING id`,
      [userId],
    ));
  });
  afterAll(() => database.close());

  const count = async (sql, params = []) => (await database.query(sql, params)).rows[0].n;

  it('deletes only refresh tokens that expired more than a day ago — revoked live ones stay', async () => {
    await database.query(
      `INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at, revoked_at) VALUES
         ($1, gen_random_uuid(), 'expired-long-ago', now() - interval '3 days', NULL),
         ($1, gen_random_uuid(), 'active', now() + interval '7 days', NULL),
         ($1, gen_random_uuid(), 'revoked-not-expired', now() + interval '7 days', now() - interval '60 days')`,
      [userId],
    );

    const deleted = await cleanup();

    expect(deleted.refreshTokens).toBe(1);
    const { rows } = await database.query('SELECT token_hash FROM refresh_tokens ORDER BY 1');
    expect(rows.map((r) => r.token_hash)).toEqual(['active', 'revoked-not-expired']);
  });

  it('deletes expired OAuth states only', async () => {
    await database.query(
      `INSERT INTO oauth_states (user_id, state_hash, expires_at) VALUES
         ($1, 'old', now() - interval '1 minute'), ($1, 'fresh', now() + interval '10 minutes')`,
      [userId],
    );

    expect((await cleanup()).oauthStates).toBe(1);
    expect(await count('SELECT count(*)::int AS n FROM oauth_states')).toBe(1);
  });

  it('deletes READ notifications older than 90 days — unread ones are kept however old', async () => {
    await database.query(
      `INSERT INTO notifications (user_id, type, title, body, read_at, created_at) VALUES
         ($1, 'sync_failed', 't', 'b', now(), now() - interval '100 days'),
         ($1, 'sync_failed', 't', 'b', NULL, now() - interval '100 days'),
         ($1, 'sync_failed', 't', 'b', now(), now() - interval '10 days')`,
      [userId],
    );

    expect((await cleanup()).notifications).toBe(1);
    expect(await count('SELECT count(*)::int AS n FROM notifications')).toBe(2);
  });

  it('deletes finished sync runs older than 90 days but never a running one', async () => {
    await database.query(
      `INSERT INTO sync_runs (google_account_id, trigger, status, started_at) VALUES
         ($1, 'manual', 'succeeded', now() - interval '100 days'),
         ($1, 'manual', 'running', now() - interval '100 days'),
         ($1, 'manual', 'failed', now() - interval '5 days')`,
      [accountId],
    );

    expect((await cleanup()).syncRuns).toBe(1);
    expect(await count('SELECT count(*)::int AS n FROM sync_runs')).toBe(2);
  });

  it('keeps the audit log for a year', async () => {
    await database.query(
      `INSERT INTO activity_logs (user_id, action, created_at) VALUES
         ($1, 'auth.login', now() - interval '400 days'),
         ($1, 'auth.login', now() - interval '300 days')`,
      [userId],
    );

    expect((await cleanup()).activityLogs).toBe(1);
    expect(await count('SELECT count(*)::int AS n FROM activity_logs')).toBe(1);
  });
});
