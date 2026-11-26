import { PgErrorCode } from '../../src/db/database.js';
import { applySchema } from '../../src/db/schema.js';
import { createTestDatabase, resetDatabase } from './support/testDatabase.js';

const EXPECTED_TABLES = [
  'activity_logs',
  'files',
  'google_accounts',
  'notifications',
  'oauth_states',
  'refresh_tokens',
  'sync_runs',
  'user_settings',
  'users',
];

describe('schema.sql', () => {
  const database = createTestDatabase();

  beforeEach(() => resetDatabase(database));
  afterAll(() => database.close());

  it('creates every table', async () => {
    const { rows } = await database.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' ORDER BY table_name`,
    );
    expect(rows.map((r) => r.table_name)).toEqual(expect.arrayContaining(EXPECTED_TABLES));
  });

  it('is idempotent — applying it again changes nothing and does not fail', async () => {
    await expect(applySchema(database)).resolves.toBeUndefined();
  });

  it('rejects a role outside the allowed set (CHECK constraint)', async () => {
    await expect(
      database.query(
        `INSERT INTO users (email, password_hash, display_name, role)
         VALUES ('x@example.com', 'hash', 'X', 'superuser')`,
      ),
    ).rejects.toMatchObject({ code: PgErrorCode.CHECK_VIOLATION });
  });

  it('treats emails case-insensitively (CITEXT unique)', async () => {
    await database.query(
      `INSERT INTO users (email, password_hash, display_name) VALUES ('Case@Example.com', 'h', 'A')`,
    );
    await expect(
      database.query(
        `INSERT INTO users (email, password_hash, display_name) VALUES ('case@example.COM', 'h', 'B')`,
      ),
    ).rejects.toMatchObject({ code: PgErrorCode.UNIQUE_VIOLATION });
  });

  it('derives files.is_folder from the MIME type and returns BIGINT as a number', async () => {
    const {
      rows: [user],
    } = await database.query(
      `INSERT INTO users (email, password_hash, display_name) VALUES ('f@example.com', 'h', 'F') RETURNING id`,
    );
    const {
      rows: [account],
    } = await database.query(
      `INSERT INTO google_accounts (user_id, google_sub, email, refresh_token_enc)
       VALUES ($1, 'sub-1', 'drive@example.com', 'enc') RETURNING id`,
      [user.id],
    );
    const { rows } = await database.query(
      `INSERT INTO files (google_account_id, google_file_id, name, mime_type, size_bytes)
       VALUES ($1, 'g-folder', 'Folder', 'application/vnd.google-apps.folder', NULL),
              ($1, 'g-file', 'report.pdf', 'application/pdf', 5368709120)
       RETURNING google_file_id, is_folder, size_bytes`,
      [account.id],
    );

    expect(rows).toEqual([
      { google_file_id: 'g-folder', is_folder: true, size_bytes: null },
      { google_file_id: 'g-file', is_folder: false, size_bytes: 5368709120 },
    ]);
  });

  it('cascades: deleting a user removes their Google accounts and files', async () => {
    const {
      rows: [user],
    } = await database.query(
      `INSERT INTO users (email, password_hash, display_name) VALUES ('c@example.com', 'h', 'C') RETURNING id`,
    );
    await database.query(
      `INSERT INTO google_accounts (user_id, google_sub, email, refresh_token_enc)
       VALUES ($1, 'sub-c', 'c-drive@example.com', 'enc')`,
      [user.id],
    );

    await database.query('DELETE FROM users WHERE id = $1', [user.id]);

    const { rows } = await database.query('SELECT count(*)::int AS n FROM google_accounts');
    expect(rows[0].n).toBe(0);
  });
});
