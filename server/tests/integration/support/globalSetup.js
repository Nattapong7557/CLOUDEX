import pg from 'pg';

import { applySchema } from '../../../src/db/schema.js';
import { createTestDatabase, TEST_DATABASE_URL } from './testDatabase.js';

const DUPLICATE_DATABASE = '42P04';

/**
 * Runs once before the integration suite: creates the test database if missing and applies the
 * current schema — so the tests always run against exactly what `schema.sql` defines.
 */
export default async function globalSetup() {
  const testDbUrl = new URL(TEST_DATABASE_URL);
  const testDbName = testDbUrl.pathname.slice(1);
  const maintenanceUrl = new URL(TEST_DATABASE_URL);
  maintenanceUrl.pathname = '/postgres';

  const admin = new pg.Client({ connectionString: maintenanceUrl.toString() });
  try {
    await admin.connect();
  } catch (err) {
    throw new Error(
      `Integration tests need PostgreSQL at ${testDbUrl.host} — start it with "npm run db:up". (${err.message})`,
      { cause: err },
    );
  }

  try {
    // Identifiers cannot be parameterized; the name comes from our own config, and we still
    // quote it with pg's escaper to be safe.
    await admin.query(`CREATE DATABASE ${admin.escapeIdentifier(testDbName)}`);
  } catch (err) {
    if (err.code !== DUPLICATE_DATABASE) throw err;
  } finally {
    await admin.end();
  }

  const database = createTestDatabase();
  try {
    await applySchema(database);
  } finally {
    await database.close();
  }
}
