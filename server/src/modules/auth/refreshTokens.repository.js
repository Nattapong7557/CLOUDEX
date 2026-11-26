const COLUMNS = 'id, user_id, family_id, expires_at, revoked_at, replaced_by_id';

/**
 * Data access for `refresh_tokens`. Stores and looks up tokens by their SHA-256 hash only.
 */
export class RefreshTokensRepository {
  #database;

  /** @param {{ database: import('../../db/database.js').Database }} deps */
  constructor({ database }) {
    this.#database = database;
  }

  /**
   * @param {{ userId: string, familyId: string, tokenHash: string, expiresAt: Date, userAgent?: string, ip?: string }} input
   * @param {import('../../db/database.js').QueryExecutor} [executor]
   * @returns {Promise<{ id: string }>}
   */
  async create(
    { userId, familyId, tokenHash, expiresAt, userAgent, ip },
    executor = this.#database,
  ) {
    const { rows } = await executor.query(
      `INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at, user_agent, ip)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id`,
      [userId, familyId, tokenHash, expiresAt, userAgent ?? null, ip ?? null],
    );
    return { id: rows[0].id };
  }

  /**
   * @param {string} tokenHash
   * @returns {Promise<RefreshTokenRecord | null>}
   */
  async findByHash(tokenHash, executor = this.#database) {
    const { rows } = await executor.query(
      `SELECT ${COLUMNS} FROM refresh_tokens WHERE token_hash = $1`,
      [tokenHash],
    );
    return rows[0] ? toRecord(rows[0]) : null;
  }

  /**
   * Atomically marks a token as rotated. The `revoked_at IS NULL` condition means that when two
   * requests race to rotate the same token, exactly ONE wins — the other gets `false`.
   *
   * @returns {Promise<boolean>} true if this call performed the rotation.
   */
  async markRotated(id, replacedById, executor = this.#database) {
    const { rowCount } = await executor.query(
      `UPDATE refresh_tokens SET revoked_at = now(), replaced_by_id = $2
       WHERE id = $1 AND revoked_at IS NULL`,
      [id, replacedById],
    );
    return rowCount === 1;
  }

  /** Revokes every still-active token of one login session (a "family"). */
  async revokeFamily(familyId, executor = this.#database) {
    await executor.query(
      'UPDATE refresh_tokens SET revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL',
      [familyId],
    );
  }

  /** Revokes every session of a user (e.g. on suspension or password change). */
  async revokeAllForUser(userId, executor = this.#database) {
    await executor.query(
      'UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL',
      [userId],
    );
  }
}

function toRecord(row) {
  return {
    id: row.id,
    userId: row.user_id,
    familyId: row.family_id,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    replacedById: row.replaced_by_id,
  };
}

/**
 * @typedef {object} RefreshTokenRecord
 * @property {string} id
 * @property {string} userId
 * @property {string} familyId
 * @property {Date} expiresAt
 * @property {Date | null} revokedAt
 * @property {string | null} replacedById
 */
