export const GoogleAccountStatus = Object.freeze({
  ACTIVE: 'active',
  REAUTH_REQUIRED: 'reauth_required',
  ERROR: 'error',
});

const COLUMNS = `
  id, user_id, google_sub, email, display_name, access_token_enc, refresh_token_enc,
  token_expires_at, scopes, status, last_error, quota_used_bytes, quota_limit_bytes, quota_scope,
  changes_page_token, root_folder_id, last_synced_at, created_at, updated_at
`;

const DEFAULT_AUTO_SYNC_MINUTES = 15;

/**
 * Data access for `google_accounts`.
 *
 * Every query that a user can trigger is scoped by BOTH the account id AND the owner's user id
 * (`…ForUser` methods). Guessing another account's UUID therefore finds nothing — this is how
 * IDOR (Insecure Direct Object Reference) is prevented at the data layer.
 */
export class GoogleAccountsRepository {
  #database;

  /** @param {{ database: import('../../db/database.js').Database }} deps */
  constructor({ database }) {
    this.#database = database;
  }

  /**
   * Inserts a newly linked account, or refreshes it when the same Google account is linked again
   * by the same user (reconnect). Reconnecting clears any previous error state.
   *
   * @param {ConnectionInput} input
   * @returns {Promise<GoogleAccount>}
   */
  async upsertConnection(input) {
    const { rows } = await this.#database.query(
      `INSERT INTO google_accounts (
         user_id, google_sub, email, display_name, access_token_enc, refresh_token_enc,
         token_expires_at, scopes, quota_used_bytes, quota_limit_bytes, quota_scope)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (user_id, google_sub) DO UPDATE SET
         email             = EXCLUDED.email,
         display_name      = EXCLUDED.display_name,
         access_token_enc  = EXCLUDED.access_token_enc,
         refresh_token_enc = EXCLUDED.refresh_token_enc,
         token_expires_at  = EXCLUDED.token_expires_at,
         scopes            = EXCLUDED.scopes,
         -- The three quota columns belong together: replace all of them, or (when the quota
         -- could not be read this time) keep all of the previous ones.
         quota_used_bytes  = CASE WHEN EXCLUDED.quota_scope IS NULL
                               THEN google_accounts.quota_used_bytes ELSE EXCLUDED.quota_used_bytes END,
         quota_limit_bytes = CASE WHEN EXCLUDED.quota_scope IS NULL
                               THEN google_accounts.quota_limit_bytes ELSE EXCLUDED.quota_limit_bytes END,
         quota_scope       = COALESCE(EXCLUDED.quota_scope, google_accounts.quota_scope),
         status            = 'active',
         last_error        = NULL
       RETURNING ${COLUMNS}`,
      [
        input.userId,
        input.googleSub,
        input.email,
        input.displayName,
        input.accessTokenEnc,
        input.refreshTokenEnc,
        input.tokenExpiresAt,
        input.scopes,
        input.quota?.usedBytes ?? null,
        input.quota?.limitBytes ?? null,
        input.quota?.scope ?? null,
      ],
    );
    return toAccount(rows[0]);
  }

  /** @returns {Promise<GoogleAccount[]>} oldest first, so the list order is stable */
  async listByUser(userId) {
    const { rows } = await this.#database.query(
      `SELECT ${COLUMNS} FROM google_accounts WHERE user_id = $1 ORDER BY created_at, id`,
      [userId],
    );
    return rows.map(toAccount);
  }

  /** @returns {Promise<GoogleAccount | null>} */
  async findByIdForUser(id, userId) {
    const { rows } = await this.#database.query(
      `SELECT ${COLUMNS} FROM google_accounts WHERE id = $1 AND user_id = $2`,
      [id, userId],
    );
    return rows[0] ? toAccount(rows[0]) : null;
  }

  /** @returns {Promise<GoogleAccount | null>} */
  async findByUserAndSub(userId, googleSub) {
    const { rows } = await this.#database.query(
      `SELECT ${COLUMNS} FROM google_accounts WHERE user_id = $1 AND google_sub = $2`,
      [userId, googleSub],
    );
    return rows[0] ? toAccount(rows[0]) : null;
  }

  /** @returns {Promise<boolean>} whether a row was deleted */
  async deleteByIdForUser(id, userId) {
    const { rowCount } = await this.#database.query(
      'DELETE FROM google_accounts WHERE id = $1 AND user_id = $2',
      [id, userId],
    );
    return rowCount === 1;
  }

  async updateAccessToken(id, { accessTokenEnc, expiresAt }) {
    await this.#database.query(
      'UPDATE google_accounts SET access_token_enc = $2, token_expires_at = $3 WHERE id = $1',
      [id, accessTokenEnc, expiresAt],
    );
  }

  /** @param {import('./storageQuota.js').AccountQuota} quota */
  async updateQuota(id, { usedBytes, limitBytes, scope }) {
    await this.#database.query(
      `UPDATE google_accounts SET quota_used_bytes = $2, quota_limit_bytes = $3, quota_scope = $4
       WHERE id = $1`,
      [id, usedBytes, limitBytes, scope],
    );
  }

  /**
   * Internal lookup without an owner check — ONLY for server-side jobs (scheduler, background
   * sync) that never act on user-supplied ids.
   * @returns {Promise<GoogleAccount | null>}
   */
  async findById(id) {
    const { rows } = await this.#database.query(
      `SELECT ${COLUMNS} FROM google_accounts WHERE id = $1`,
      [id],
    );
    return rows[0] ? toAccount(rows[0]) : null;
  }

  /**
   * Accounts whose auto-sync interval has elapsed, oldest sync first. Users without a settings row
   * get the default interval; 0 minutes means auto-sync is switched off. Suspended users and
   * accounts needing reconnection are skipped — syncing them would only fail.
   *
   * @param {Date} now
   * @param {number} limit
   * @returns {Promise<GoogleAccount[]>}
   */
  async listDueForSync(now, limit) {
    const { rows } = await this.#database.query(
      `SELECT ${COLUMNS.split(',')
        .map((c) => `ga.${c.trim()}`)
        .join(', ')}
       FROM google_accounts ga
       JOIN users u ON u.id = ga.user_id
       LEFT JOIN user_settings s ON s.user_id = ga.user_id
       WHERE ga.status = 'active'
         AND u.status = 'active'
         AND COALESCE(s.auto_sync_interval_minutes, $3) > 0
         AND (ga.last_synced_at IS NULL
              OR ga.last_synced_at <= $1::timestamptz
                 - make_interval(mins => COALESCE(s.auto_sync_interval_minutes, $3)))
       ORDER BY ga.last_synced_at NULLS FIRST, ga.id
       LIMIT $2`,
      [now, limit, DEFAULT_AUTO_SYNC_MINUTES],
    );
    return rows.map(toAccount);
  }

  /** Stores the bookmark for the next incremental sync and marks the account healthy. */
  async recordSyncSuccess(id, { changesPageToken, rootFolderId }) {
    await this.#database.query(
      `UPDATE google_accounts SET changes_page_token = $2,
         root_folder_id = COALESCE($3, root_folder_id), last_synced_at = now(), last_error = NULL
       WHERE id = $1`,
      [id, changesPageToken, rootFolderId],
    );
  }

  /** Forgets the incremental-sync bookmark so the next sync is a full one. */
  async resetChangesPageToken(id) {
    await this.#database.query(
      'UPDATE google_accounts SET changes_page_token = NULL WHERE id = $1',
      [id],
    );
  }

  async recordSyncError(id, reason) {
    await this.#database.query('UPDATE google_accounts SET last_error = $2 WHERE id = $1', [
      id,
      reason,
    ]);
  }

  /**
   * @returns {Promise<boolean>} true only on the TRANSITION into reauth_required — so the user is
   *   notified once, not on every failed call afterwards.
   */
  async markReauthRequired(id, reason) {
    const { rowCount } = await this.#database.query(
      `UPDATE google_accounts SET status = 'reauth_required', last_error = $2,
         access_token_enc = NULL, token_expires_at = NULL
       WHERE id = $1 AND status <> 'reauth_required'`,
      [id, reason],
    );
    return rowCount === 1;
  }
}

function toAccount(row) {
  return {
    id: row.id,
    userId: row.user_id,
    googleSub: row.google_sub,
    email: row.email,
    displayName: row.display_name,
    accessTokenEnc: row.access_token_enc,
    refreshTokenEnc: row.refresh_token_enc,
    tokenExpiresAt: row.token_expires_at,
    scopes: row.scopes,
    status: row.status,
    lastError: row.last_error,
    quotaUsedBytes: row.quota_used_bytes,
    quotaLimitBytes: row.quota_limit_bytes,
    quotaScope: row.quota_scope,
    changesPageToken: row.changes_page_token,
    rootFolderId: row.root_folder_id,
    lastSyncedAt: row.last_synced_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * @typedef {object} ConnectionInput
 * @property {string} userId
 * @property {string} googleSub
 * @property {string} email
 * @property {string} displayName
 * @property {string} accessTokenEnc
 * @property {string} refreshTokenEnc
 * @property {Date | null} tokenExpiresAt
 * @property {string[]} scopes
 * @property {import('./storageQuota.js').AccountQuota | null} quota  null = could not be read
 *
 * @typedef {ReturnType<typeof toAccount>} GoogleAccount
 */
