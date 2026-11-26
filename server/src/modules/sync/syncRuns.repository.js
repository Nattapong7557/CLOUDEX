export const SyncTrigger = Object.freeze({
  INITIAL: 'initial',
  MANUAL: 'manual',
  SCHEDULED: 'scheduled',
});

export const SyncRunStatus = Object.freeze({
  RUNNING: 'running',
  SUCCEEDED: 'succeeded',
  FAILED: 'failed',
});

const COLUMNS =
  'id, google_account_id, trigger, status, items_changed, error_message, started_at, finished_at';

/** History of synchronisations — feeds the Sync Status page. */
export class SyncRunsRepository {
  #database;

  /** @param {{ database: import('../../db/database.js').Database }} deps */
  constructor({ database }) {
    this.#database = database;
  }

  /** @returns {Promise<SyncRun>} */
  async start(accountId, trigger) {
    const { rows } = await this.#database.query(
      `INSERT INTO sync_runs (google_account_id, trigger) VALUES ($1, $2) RETURNING ${COLUMNS}`,
      [accountId, trigger],
    );
    return toRun(rows[0]);
  }

  /** @param {{ status: 'succeeded'|'failed', itemsChanged?: number, errorMessage?: string | null }} result */
  async finish(runId, { status, itemsChanged = 0, errorMessage = null }) {
    await this.#database.query(
      `UPDATE sync_runs SET status = $2, items_changed = $3, error_message = $4, finished_at = now()
       WHERE id = $1`,
      [runId, status, itemsChanged, errorMessage],
    );
  }

  /**
   * A crash or restart can leave runs stuck in "running". Called at startup: any such run cannot
   * still be alive, so it is closed as failed.
   * @returns {Promise<number>}
   */
  async failInterrupted() {
    const { rowCount } = await this.#database.query(
      `UPDATE sync_runs SET status = 'failed', error_message = 'INTERRUPTED', finished_at = now()
       WHERE status = 'running'`,
    );
    return rowCount;
  }

  /**
   * Most recent runs across a user's accounts, newest first.
   * @returns {Promise<SyncRun[]>}
   */
  async listRecentForUser(userId, limit) {
    const { rows } = await this.#database.query(
      `SELECT r.${COLUMNS.split(', ').join(', r.')}
       FROM sync_runs r JOIN google_accounts a ON a.id = r.google_account_id
       WHERE a.user_id = $1
       ORDER BY r.started_at DESC, r.id
       LIMIT $2`,
      [userId, limit],
    );
    return rows.map(toRun);
  }

  /** @returns {Promise<Map<string, SyncRun>>} latest run per account */
  async latestByAccounts(accountIds) {
    if (accountIds.length === 0) return new Map();
    const { rows } = await this.#database.query(
      `SELECT DISTINCT ON (google_account_id) ${COLUMNS}
       FROM sync_runs WHERE google_account_id = ANY($1::uuid[])
       ORDER BY google_account_id, started_at DESC`,
      [accountIds],
    );
    return new Map(rows.map((row) => [row.google_account_id, toRun(row)]));
  }
}

function toRun(row) {
  return {
    id: row.id,
    accountId: row.google_account_id,
    trigger: row.trigger,
    status: row.status,
    itemsChanged: row.items_changed,
    errorMessage: row.error_message,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
  };
}

/** @typedef {ReturnType<typeof toRun>} SyncRun */
