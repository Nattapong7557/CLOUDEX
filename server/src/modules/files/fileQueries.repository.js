import { categorySqlCondition } from './fileCategories.js';
import { decodeCursor, encodeCursor, invalidCursorError } from './pagination.js';

/**
 * READ side of the files feature (listing, searching, browsing). The WRITE side — keeping the table
 * in step with Drive — lives in FilesRepository and is used only by the sync engine. Splitting
 * reads from writes keeps each class small and lets each evolve on its own (a light form of CQRS).
 *
 * SECURITY: every query joins `google_accounts` and filters by the requesting user's id, so a user
 * can only ever see files from accounts THEY linked, whatever ids they put in the URL.
 */

/**
 * Supported orderings. Each lists the SQL expressions that form the keyset, all sorted in the same
 * direction so a single row-comparison `(a, b, c) > ($1, $2, $3)` finds the next page.
 */
const SORTS = {
  modified: {
    keys: ["COALESCE(f.modified_time, 'epoch'::timestamptz)", 'f.id'],
    direction: 'DESC',
  },
  name: { keys: ['lower(f.name)', 'f.id'], direction: 'ASC' },
  // Folder browsing: folders first, then alphabetical — like every file manager.
  folderView: { keys: ['f.is_folder = false', 'lower(f.name)', 'f.id'], direction: 'ASC' },
};

export const SORT_NAMES = Object.freeze(Object.keys(SORTS));

const FILE_COLUMNS = `
  f.id, f.google_account_id, f.google_file_id, f.name, f.mime_type, f.is_folder, f.size_bytes,
  f.parent_google_id, f.trashed, f.created_time, f.modified_time, f.web_view_link,
  ga.email AS account_email
`;

export class FileQueriesRepository {
  #database;

  /** @param {{ database: import('../../db/database.js').Database }} deps */
  constructor({ database }) {
    this.#database = database;
  }

  /**
   * @param {FileListQuery} query
   * @returns {Promise<{ items: FileRow[], nextCursor: string | null }>}
   */
  async list(query) {
    const sort = SORTS[query.sort];
    const values = [];
    const bind = (value) => {
      values.push(value);
      return `$${values.length}`;
    };

    const where = [`ga.user_id = ${bind(query.userId)}`, `f.trashed = ${bind(query.trashed)}`];
    if (query.accountId) where.push(`f.google_account_id = ${bind(query.accountId)}`);
    if (query.parentGoogleId) where.push(`f.parent_google_id = ${bind(query.parentGoogleId)}`);
    if (!query.includeFolders) where.push('NOT f.is_folder');
    if (query.category) where.push(categorySqlCondition(query.category, bind));
    if (query.search) {
      // The user's text is data, not a pattern: escape LIKE wildcards so "100%" or "a_b" match
      // literally instead of acting as wildcards (LIKE-injection).
      where.push(`f.name ILIKE ${bind(`%${escapeLike(query.search)}%`)} ESCAPE '\\'`);
    }
    if (query.modifiedFrom) where.push(`f.modified_time >= ${bind(query.modifiedFrom)}`);
    if (query.modifiedTo) where.push(`f.modified_time < ${bind(query.modifiedTo)}`);

    const after = decodeCursor(query.cursor, query.sort, sort.keys.length);
    if (after) {
      const operator = sort.direction === 'DESC' ? '<' : '>';
      where.push(`(${sort.keys.join(', ')}) ${operator} (${after.map(bind).join(', ')})`);
    }

    const keyColumns = sort.keys.map((key, i) => `${key} AS sort_key_${i}`).join(', ');
    const orderBy = sort.keys.map((key) => `${key} ${sort.direction}`).join(', ');

    const sql = `SELECT ${FILE_COLUMNS}, ${keyColumns}
       FROM files f JOIN google_accounts ga ON ga.id = f.google_account_id
       WHERE ${where.join(' AND ')}
       ORDER BY ${orderBy}
       LIMIT ${bind(query.limit + 1)}`; // one extra row tells us whether another page exists

    let rows;
    try {
      ({ rows } = await this.#database.query(sql, values));
    } catch (err) {
      // A tampered cursor carrying values of the wrong type (e.g. "abc" where a date belongs).
      if (after && INVALID_VALUE_CODES.has(err.code)) throw invalidCursorError();
      throw err;
    }

    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    const last = page.at(-1);
    const nextCursor = hasMore
      ? encodeCursor(
          query.sort,
          sort.keys.map((_, i) => serialise(last[`sort_key_${i}`])),
        )
      : null;

    return { items: page.map(toFileRow), nextCursor };
  }

  /**
   * @returns {Promise<FileRow | null>}
   */
  async findByIdForUser(fileId, userId) {
    const { rows } = await this.#database.query(
      `SELECT ${FILE_COLUMNS}
       FROM files f JOIN google_accounts ga ON ga.id = f.google_account_id
       WHERE f.id = $1 AND ga.user_id = $2`,
      [fileId, userId],
    );
    return rows[0] ? toFileRow(rows[0]) : null;
  }

  /**
   * Per-MIME-type counts and sizes across all of a user's accounts (non-trashed), plus how many
   * items sit in the trash. Grouping by MIME type in SQL keeps the result tiny; mapping MIME types
   * to categories happens in JavaScript with the same rules the rest of the app uses.
   *
   * @returns {Promise<{ byMimeType: Array<{ mimeType: string, count: number, bytes: number }>, trashedCount: number }>}
   */
  async statsForUser(userId) {
    const [byType, trashed] = await Promise.all([
      this.#database.query(
        `SELECT f.mime_type, count(*)::int AS n, COALESCE(sum(f.size_bytes), 0)::bigint AS bytes
         FROM files f JOIN google_accounts ga ON ga.id = f.google_account_id
         WHERE ga.user_id = $1 AND NOT f.trashed
         GROUP BY f.mime_type`,
        [userId],
      ),
      this.#database.query(
        `SELECT count(*)::int AS n
         FROM files f JOIN google_accounts ga ON ga.id = f.google_account_id
         WHERE ga.user_id = $1 AND f.trashed`,
        [userId],
      ),
    ]);
    return {
      byMimeType: byType.rows.map((row) => ({
        mimeType: row.mime_type,
        count: row.n,
        bytes: row.bytes,
      })),
      trashedCount: trashed.rows[0].n,
    };
  }

  /**
   * Looks a file up by its Google id inside one account — still scoped to the requesting user.
   * @returns {Promise<FileRow | null>}
   */
  async findByGoogleIdForUser(accountId, googleFileId, userId) {
    const { rows } = await this.#database.query(
      `SELECT ${FILE_COLUMNS}
       FROM files f JOIN google_accounts ga ON ga.id = f.google_account_id
       WHERE f.google_account_id = $1 AND f.google_file_id = $2 AND ga.user_id = $3`,
      [accountId, googleFileId, userId],
    );
    return rows[0] ? toFileRow(rows[0]) : null;
  }

  /**
   * The chain of folders from the top of the Drive down to `folderGoogleId` (inclusive), walked
   * upwards with a recursive query. Depth is capped as a guard against malformed parent cycles.
   *
   * @returns {Promise<Array<{ googleFileId: string, name: string }>>} top-most first
   */
  async folderPath(accountId, folderGoogleId) {
    const { rows } = await this.#database.query(
      `WITH RECURSIVE chain AS (
         SELECT google_file_id, name, parent_google_id, 0 AS depth
         FROM files WHERE google_account_id = $1 AND google_file_id = $2 AND is_folder
         UNION ALL
         SELECT f.google_file_id, f.name, f.parent_google_id, c.depth + 1
         FROM files f JOIN chain c ON f.google_file_id = c.parent_google_id
         WHERE f.google_account_id = $1 AND c.depth < 50
       )
       SELECT google_file_id, name FROM chain ORDER BY depth DESC`,
      [accountId, folderGoogleId],
    );
    return rows.map((row) => ({ googleFileId: row.google_file_id, name: row.name }));
  }
}

/** PostgreSQL: invalid text representation / datetime format / datetime out of range. */
const INVALID_VALUE_CODES = new Set(['22P02', '22007', '22008']);

function escapeLike(text) {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/** Cursor values must survive JSON: dates become ISO strings. */
function serialise(value) {
  return value instanceof Date ? value.toISOString() : value;
}

function toFileRow(row) {
  return {
    id: row.id,
    accountId: row.google_account_id,
    accountEmail: row.account_email,
    googleFileId: row.google_file_id,
    name: row.name,
    mimeType: row.mime_type,
    isFolder: row.is_folder,
    sizeBytes: row.size_bytes,
    parentGoogleId: row.parent_google_id,
    trashed: row.trashed,
    createdTime: row.created_time,
    modifiedTime: row.modified_time,
    webViewLink: row.web_view_link,
  };
}

/**
 * @typedef {object} FileListQuery
 * @property {string} userId
 * @property {'modified'|'name'|'folderView'} sort
 * @property {number} limit
 * @property {boolean} trashed
 * @property {boolean} includeFolders
 * @property {string} [accountId]
 * @property {string} [parentGoogleId]
 * @property {string} [category]
 * @property {string} [search]
 * @property {string} [modifiedFrom]
 * @property {string} [modifiedTo]
 * @property {string} [cursor]
 *
 * @typedef {ReturnType<typeof toFileRow>} FileRow
 */
