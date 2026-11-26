/**
 * Short-lived, single-use records that tie a Google OAuth flow to the CLOUDEX user who started it.
 */
export class OAuthStatesRepository {
  #database;

  /** @param {{ database: import('../../db/database.js').Database }} deps */
  constructor({ database }) {
    this.#database = database;
  }

  /**
   * Stores a new state and opportunistically removes expired ones (no separate cleanup job needed).
   * @param {{ userId: string, stateHash: string, codeVerifier: string, expiresAt: Date }} input
   */
  async create({ userId, stateHash, codeVerifier, expiresAt }) {
    await this.#database.query('DELETE FROM oauth_states WHERE expires_at < now()');
    await this.#database.query(
      `INSERT INTO oauth_states (user_id, state_hash, code_verifier, expires_at)
       VALUES ($1, $2, $3, $4)`,
      [userId, stateHash, codeVerifier, expiresAt],
    );
  }

  /**
   * Atomically reads AND deletes a state. DELETE … RETURNING guarantees that even two simultaneous
   * callbacks with the same state cannot both succeed — a state works exactly once.
   *
   * @param {string} stateHash
   * @returns {Promise<{ userId: string, codeVerifier: string, expiresAt: Date } | null>}
   */
  async consume(stateHash) {
    const { rows } = await this.#database.query(
      `DELETE FROM oauth_states WHERE state_hash = $1
       RETURNING user_id, code_verifier, expires_at`,
      [stateHash],
    );
    if (!rows[0]) return null;
    return {
      userId: rows[0].user_id,
      codeVerifier: rows[0].code_verifier,
      expiresAt: rows[0].expires_at,
    };
  }
}
