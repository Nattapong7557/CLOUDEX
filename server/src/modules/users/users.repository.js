import { ConflictError } from '../../core/errors.js';
import { PgErrorCode } from '../../db/database.js';

export const UserRole = Object.freeze({ CUSTOMER: 'customer', ADMIN: 'admin' });
export const UserStatus = Object.freeze({ ACTIVE: 'active', SUSPENDED: 'suspended' });

const USER_COLUMNS = `
  id, email, password_hash, display_name, role, status, last_login_at, created_at, updated_at
`;

/**
 * Data access for the `users` table — SQL lives here and nowhere else.
 *
 * Every method takes an optional `executor`: pass a transaction executor to make the call part of
 * a larger transaction, or omit it to run on the shared pool.
 */
export class UsersRepository {
  #database;

  /** @param {{ database: import('../../db/database.js').Database }} deps */
  constructor({ database }) {
    this.#database = database;
  }

  /**
   * @param {{ email: string, passwordHash: string, displayName: string, role?: string }} input
   * @param {import('../../db/database.js').QueryExecutor} [executor]
   * @returns {Promise<User>}
   * @throws {ConflictError} EMAIL_TAKEN when the email already exists (case-insensitive).
   */
  async create(
    { email, passwordHash, displayName, role = UserRole.CUSTOMER },
    executor = this.#database,
  ) {
    try {
      const { rows } = await executor.query(
        `INSERT INTO users (email, password_hash, display_name, role)
         VALUES ($1, $2, $3, $4)
         RETURNING ${USER_COLUMNS}`,
        [email, passwordHash, displayName, role],
      );
      return toUser(rows[0]);
    } catch (err) {
      if (err.code === PgErrorCode.UNIQUE_VIOLATION) {
        throw new ConflictError('This email is already registered', { code: 'EMAIL_TAKEN' });
      }
      throw err;
    }
  }

  /**
   * @param {string} email  Matched case-insensitively (CITEXT column).
   * @param {import('../../db/database.js').QueryExecutor} [executor]
   * @returns {Promise<User | null>}
   */
  async findByEmail(email, executor = this.#database) {
    const { rows } = await executor.query(`SELECT ${USER_COLUMNS} FROM users WHERE email = $1`, [
      email,
    ]);
    return rows[0] ? toUser(rows[0]) : null;
  }

  /**
   * @param {string} id
   * @param {import('../../db/database.js').QueryExecutor} [executor]
   * @returns {Promise<User | null>}
   */
  async findById(id, executor = this.#database) {
    const { rows } = await executor.query(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [id]);
    return rows[0] ? toUser(rows[0]) : null;
  }

  /**
   * @param {string} id
   * @param {Date} at
   * @param {import('../../db/database.js').QueryExecutor} [executor]
   */
  async updateLastLoginAt(id, at, executor = this.#database) {
    await executor.query('UPDATE users SET last_login_at = $2 WHERE id = $1', [id, at]);
  }

  /** @returns {Promise<User | null>} */
  async updateDisplayName(id, displayName) {
    const { rows } = await this.#database.query(
      `UPDATE users SET display_name = $2 WHERE id = $1 RETURNING ${USER_COLUMNS}`,
      [id, displayName],
    );
    return rows[0] ? toUser(rows[0]) : null;
  }

  async updatePasswordHash(id, passwordHash, executor = this.#database) {
    await executor.query('UPDATE users SET password_hash = $2 WHERE id = $1', [id, passwordHash]);
  }
}

/** Maps a snake_case DB row to the camelCase domain object used everywhere else. */
function toUser(row) {
  return {
    id: row.id,
    email: row.email,
    passwordHash: row.password_hash,
    displayName: row.display_name,
    role: row.role,
    status: row.status,
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * @typedef {object} User
 * @property {string} id
 * @property {string} email
 * @property {string} passwordHash  Never send this to a client.
 * @property {string} displayName
 * @property {'customer'|'admin'} role
 * @property {'active'|'suspended'} status
 * @property {Date | null} lastLoginAt
 * @property {Date} createdAt
 * @property {Date} updatedAt
 */
