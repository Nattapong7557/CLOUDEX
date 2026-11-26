import pino from 'pino';

import { createPool, Database } from '../../../src/db/database.js';

/**
 * A dedicated database for tests — tests wipe their data, so they must never touch the dev DB.
 * Override with TEST_DATABASE_URL (e.g. in CI).
 */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgres://cloudex:cloudex_dev_password@localhost:5432/cloudex_test';

export function createTestDatabase() {
  return new Database(
    createPool({ url: TEST_DATABASE_URL, poolMax: 5 }, pino({ level: 'silent' })),
  );
}

/** Empties every table so each test starts from a known state. */
export async function resetDatabase(database) {
  // users CASCADE reaches every table with a foreign key to it; activity_logs uses SET NULL.
  await database.query('TRUNCATE users, activity_logs RESTART IDENTITY CASCADE');
}
