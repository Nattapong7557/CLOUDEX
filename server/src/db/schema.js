import { readFile } from 'node:fs/promises';

const SCHEMA_PATH = new URL('./schema.sql', import.meta.url);

/**
 * Applies `schema.sql` inside one transaction — if any statement fails, nothing is applied.
 * The SQL is idempotent, so this is safe to run on every setup.
 *
 * @param {import('./database.js').Database} database
 */
export async function applySchema(database) {
  const sql = await readFile(SCHEMA_PATH, 'utf8');
  await database.transaction((tx) => tx.query(sql));
}
