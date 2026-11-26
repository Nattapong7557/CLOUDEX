import pg from 'pg';

// BIGINT (OID 20) arrives as a string by default because JS numbers lose precision above 2^53.
// Our BIGINT columns hold byte counts; 2^53 bytes ≈ 9 petabytes, so Number is safe here.
const PG_INT8_OID = 20;
pg.types.setTypeParser(PG_INT8_OID, (value) => Number(value));

/**
 * Creates the PostgreSQL connection pool.
 *
 * A pool keeps a few connections open and lends them to queries, instead of opening a new TCP
 * connection (slow) for every request.
 *
 * @param {{ url: string, poolMax: number }} options
 * @param {import('pino').Logger} logger
 */
export function createPool({ url, poolMax }, logger) {
  const pool = new pg.Pool({
    connectionString: url,
    max: poolMax,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });

  // An idle client can error (e.g. DB restarted). Without this listener Node would crash the process.
  pool.on('error', (err) => logger.error({ err }, 'Unexpected error on idle PostgreSQL client'));

  return pool;
}

/**
 * Thin facade over the pool. Repositories depend on this class, not on `pg` directly, so the
 * driver is an implementation detail that can be swapped or faked in tests (Dependency Inversion).
 */
export class Database {
  #pool;

  /** @param {import('pg').Pool} pool */
  constructor(pool) {
    this.#pool = pool;
  }

  /**
   * Runs a parameterized query. Values are ALWAYS passed separately from the SQL text
   * (`$1, $2…`), which makes SQL injection impossible through these values.
   *
   * @param {string} text
   * @param {unknown[]} [params]
   */
  query(text, params = []) {
    return this.#pool.query(text, params);
  }

  /**
   * Runs `work` inside a transaction: either EVERY statement succeeds (COMMIT) or NONE of them
   * take effect (ROLLBACK). All statements must use the `executor` passed to `work`, because a
   * transaction belongs to one specific connection.
   *
   * Nested calls are not supported — pass the executor down instead (see repositories).
   *
   * @template T
   * @param {(executor: QueryExecutor) => Promise<T>} work
   * @returns {Promise<T>}
   */
  async transaction(work) {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work({ query: (text, params = []) => client.query(text, params) });
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Runs `work` only if no one else currently holds the lock named `key` — across ALL server
   * processes, because the lock lives in PostgreSQL. Used so one Drive account is never synced by
   * two jobs at once (e.g. the scheduler and a manual "Sync" click).
   *
   * Session-level advisory locks belong to one connection, so a connection is held for the whole
   * duration of `work`. If the process crashes, PostgreSQL drops the connection and the lock with it
   * — a lock can never stay stuck.
   *
   * @template T
   * @param {string} key
   * @param {() => Promise<T>} work
   * @returns {Promise<{ acquired: false } | { acquired: true, result: T }>}
   */
  async withAdvisoryLock(key, work) {
    const client = await this.#pool.connect();
    let connectionIsSuspect = false;
    try {
      const { rows } = await client.query(
        'SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS acquired',
        [key],
      );
      if (!rows[0].acquired) return { acquired: false };

      try {
        return { acquired: true, result: await work() };
      } finally {
        try {
          await client.query('SELECT pg_advisory_unlock(hashtextextended($1, 0))', [key]);
        } catch {
          // Never return a connection that may still hold the lock to the pool.
          connectionIsSuspect = true;
        }
      }
    } finally {
      client.release(connectionIsSuspect);
    }
  }

  /** The database server's current time (not the start of a transaction). */
  async currentTime() {
    const { rows } = await this.#pool.query('SELECT clock_timestamp() AS now');
    return rows[0].now;
  }

  /** Verifies the database is reachable. Throws if it is not. */
  async ping() {
    await this.#pool.query('SELECT 1');
  }

  close() {
    return this.#pool.end();
  }
}

/**
 * Anything that can run a query: the Database itself, or a transaction-bound executor.
 * Repositories accept a QueryExecutor so the caller decides whether work is transactional.
 * @typedef {{ query(text: string, params?: unknown[]): Promise<import('pg').QueryResult> }} QueryExecutor
 */

/** PostgreSQL error codes the app reacts to. */
export const PgErrorCode = Object.freeze({
  UNIQUE_VIOLATION: '23505',
  FOREIGN_KEY_VIOLATION: '23503',
  CHECK_VIOLATION: '23514',
});
