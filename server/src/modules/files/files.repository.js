/**
 * Data access for `files` — CLOUDEX's local copy of Drive metadata (never file contents).
 *
 * Writes come from the sync engine in batches of up to 1000 rows. Instead of 1000 separate
 * INSERTs (1000 round-trips), each batch is ONE statement: the rows are sent as parallel arrays
 * and expanded server-side with UNNEST.
 */
export class FilesRepository {
  #database;

  /** @param {{ database: import('../../db/database.js').Database }} deps */
  constructor({ database }) {
    this.#database = database;
  }

  /**
   * Inserts new files and updates known ones (matched on account + Google file id).
   * @param {string} accountId
   * @param {import('../../integrations/google/googleDriveApi.js').DriveFile[]} files
   * @param {import('../../db/database.js').QueryExecutor} [executor]
   */
  async upsertMany(accountId, files, executor = this.#database) {
    if (files.length === 0) return;

    const column = (pick) => files.map(pick);
    await executor.query(
      `INSERT INTO files (
         google_account_id, google_file_id, name, mime_type, size_bytes, parent_google_id,
         trashed, created_time, modified_time, web_view_link, icon_link, thumbnail_link, synced_at)
       SELECT $1, f.*, now()
       FROM UNNEST(
         $2::text[], $3::text[], $4::text[], $5::bigint[], $6::text[],
         $7::boolean[], $8::timestamptz[], $9::timestamptz[], $10::text[], $11::text[], $12::text[]
       ) AS f
       ON CONFLICT (google_account_id, google_file_id) DO UPDATE SET
         name             = EXCLUDED.name,
         mime_type        = EXCLUDED.mime_type,
         size_bytes       = EXCLUDED.size_bytes,
         parent_google_id = EXCLUDED.parent_google_id,
         trashed          = EXCLUDED.trashed,
         created_time     = EXCLUDED.created_time,
         modified_time    = EXCLUDED.modified_time,
         web_view_link    = EXCLUDED.web_view_link,
         icon_link        = EXCLUDED.icon_link,
         thumbnail_link   = EXCLUDED.thumbnail_link,
         synced_at        = EXCLUDED.synced_at`,
      [
        accountId,
        column((f) => f.googleFileId),
        column((f) => f.name),
        column((f) => f.mimeType),
        column((f) => f.sizeBytes),
        column((f) => f.parentGoogleId),
        column((f) => f.trashed),
        column((f) => f.createdTime),
        column((f) => f.modifiedTime),
        column((f) => f.webViewLink),
        column((f) => f.iconLink),
        column((f) => f.thumbnailLink),
      ],
    );
  }

  /**
   * @param {string} accountId
   * @param {string[]} googleFileIds
   * @param {import('../../db/database.js').QueryExecutor} [executor]
   */
  async deleteByGoogleIds(accountId, googleFileIds, executor = this.#database) {
    if (googleFileIds.length === 0) return;
    await executor.query(
      'DELETE FROM files WHERE google_account_id = $1 AND google_file_id = ANY($2::text[])',
      [accountId, googleFileIds],
    );
  }

  /**
   * "Sweep" step of a full sync: every file still present in Drive was touched (synced_at bumped)
   * during this run, so anything older than the run start has disappeared from Drive.
   * @returns {Promise<number>} rows removed
   */
  async deleteNotSyncedSince(accountId, since, executor = this.#database) {
    const { rowCount } = await executor.query(
      'DELETE FROM files WHERE google_account_id = $1 AND synced_at < $2',
      [accountId, since],
    );
    return rowCount;
  }

  /** @returns {Promise<Map<string, number>>} accountId → number of (non-trashed) files */
  async countByAccounts(accountIds) {
    if (accountIds.length === 0) return new Map();
    const { rows } = await this.#database.query(
      `SELECT google_account_id, count(*)::int AS n FROM files
       WHERE google_account_id = ANY($1::uuid[]) AND NOT trashed
       GROUP BY google_account_id`,
      [accountIds],
    );
    return new Map(rows.map((row) => [row.google_account_id, row.n]));
  }
}
