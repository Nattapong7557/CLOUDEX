import { decodeCursor, encodeCursor } from '../files/pagination.js';

/**
 * Read models for the admin area.
 *
 * PRIVACY BY CONSTRUCTION: none of these queries select from the `files` table except as an
 * aggregate COUNT. There is simply no code path through which an admin could receive a file name,
 * a file id or file content (design decision D2).
 */
export class AdminRepository {
  #database;

  /** @param {{ database: import('../../db/database.js').Database }} deps */
  constructor({ database }) {
    this.#database = database;
  }

  async systemStats() {
    const { rows } = await this.#database.query(`
      SELECT
        (SELECT count(*)::int FROM users)                                          AS users_total,
        (SELECT count(*)::int FROM users WHERE status = 'suspended')               AS users_suspended,
        (SELECT count(*)::int FROM users WHERE role = 'admin')                     AS admins,
        (SELECT count(*)::int FROM users WHERE created_at >= now() - interval '7 days') AS users_new_7d,
        (SELECT count(*)::int FROM google_accounts)                                AS accounts_total,
        (SELECT count(*)::int FROM google_accounts WHERE status <> 'active')       AS accounts_need_reauth,
        (SELECT count(*)::int FROM files WHERE NOT is_folder)                      AS files_total,
        (SELECT count(*)::int FROM sync_runs
           WHERE status = 'failed' AND started_at >= now() - interval '24 hours') AS sync_failures_24h,
        (SELECT count(*)::int FROM activity_logs
           WHERE action = 'auth.login_failed' AND created_at >= now() - interval '24 hours') AS failed_logins_24h
    `);
    const r = rows[0];
    return {
      users: {
        total: r.users_total,
        suspended: r.users_suspended,
        admins: r.admins,
        newLast7Days: r.users_new_7d,
      },
      driveAccounts: { total: r.accounts_total, needingReconnect: r.accounts_need_reauth },
      files: { total: r.files_total },
      security: {
        syncFailuresLast24h: r.sync_failures_24h,
        failedLoginsLast24h: r.failed_logins_24h,
      },
    };
  }

  /**
   * @param {{ search?: string, status?: string, role?: string, cursor?: string, limit: number }} query
   */
  async listUsers({ search, status, role, cursor, limit }) {
    const values = [];
    const bind = (value) => {
      values.push(value);
      return `$${values.length}`;
    };
    const where = [];
    if (search) {
      const pattern = bind(`%${escapeLike(search)}%`);
      where.push(
        `(u.email ILIKE ${pattern} ESCAPE '\\' OR u.display_name ILIKE ${pattern} ESCAPE '\\')`,
      );
    }
    if (status) where.push(`u.status = ${bind(status)}`);
    if (role) where.push(`u.role = ${bind(role)}`);

    const after = decodeCursor(cursor, 'adminUsers', 2);
    if (after) where.push(`(u.created_at, u.id) < (${bind(after[0])}, ${bind(after[1])})`);

    const { rows } = await this.#database.query(
      `SELECT u.id, u.email, u.display_name, u.role, u.status, u.last_login_at, u.created_at,
              (SELECT count(*)::int FROM google_accounts ga WHERE ga.user_id = u.id) AS drive_accounts
       FROM users u
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY u.created_at DESC, u.id DESC
       LIMIT ${bind(limit + 1)}`,
      values,
    );

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page.at(-1);
    return {
      items: page.map(toAdminUser),
      nextCursor: hasMore
        ? encodeCursor('adminUsers', [last.created_at.toISOString(), last.id])
        : null,
    };
  }

  /** @returns {Promise<object | null>} */
  async findUser(id) {
    const { rows } = await this.#database.query(
      `SELECT u.id, u.email, u.display_name, u.role, u.status, u.last_login_at, u.created_at,
              (SELECT count(*)::int FROM google_accounts ga WHERE ga.user_id = u.id) AS drive_accounts
       FROM users u WHERE u.id = $1`,
      [id],
    );
    return rows[0] ? toAdminUser(rows[0]) : null;
  }

  /** Linked Drives of one user — which address and whether it works, nothing about content. */
  async driveAccountsOf(userId) {
    const { rows } = await this.#database.query(
      `SELECT ga.id, ga.email, ga.status, ga.quota_scope, ga.last_synced_at, ga.created_at,
              (SELECT count(*)::int FROM files f WHERE f.google_account_id = ga.id AND NOT f.is_folder) AS file_count
       FROM google_accounts ga WHERE ga.user_id = $1 ORDER BY ga.created_at`,
      [userId],
    );
    return rows.map((row) => ({
      id: row.id,
      email: row.email,
      status: row.status,
      storageScope: row.quota_scope,
      fileCount: row.file_count,
      lastSyncedAt: row.last_synced_at,
      connectedAt: row.created_at,
    }));
  }

  /** Number of ACTIVE admins other than `exceptUserId`, read inside the caller's transaction. */
  async countOtherActiveAdmins(exceptUserId, executor) {
    const { rows } = await executor.query(
      `SELECT count(*)::int AS n FROM users
       WHERE role = 'admin' AND status = 'active' AND id <> $1`,
      [exceptUserId],
    );
    return rows[0].n;
  }

  async updateUser(id, { status, role }, executor) {
    const { rows } = await executor.query(
      `UPDATE users SET status = COALESCE($2, status), role = COALESCE($3, role)
       WHERE id = $1 RETURNING id`,
      [id, status ?? null, role ?? null],
    );
    return rows.length === 1;
  }

  async deleteUser(id, executor) {
    await executor.query('DELETE FROM users WHERE id = $1', [id]);
  }

  /**
   * @param {{ userId?: string, action?: string, from?: string, to?: string, cursor?: string, limit: number }} query
   */
  async listActivity({ userId, action, from, to, cursor, limit }) {
    const values = [];
    const bind = (value) => {
      values.push(value);
      return `$${values.length}`;
    };
    const where = [];
    if (userId) where.push(`a.user_id = ${bind(userId)}`);
    if (action) where.push(`a.action = ${bind(action)}`);
    if (from) where.push(`a.created_at >= ${bind(from)}`);
    if (to) where.push(`a.created_at < ${bind(to)}`);
    // The id is a monotonically increasing identity, so it alone is a stable keyset.
    const after = decodeCursor(cursor, 'adminActivity', 1);
    if (after) where.push(`a.id < ${bind(after[0])}`);

    const { rows } = await this.#database.query(
      `SELECT a.id, a.user_id, u.email AS user_email, a.action, a.target_type, a.target_id,
              host(a.ip) AS ip, a.user_agent, a.metadata, a.created_at
       FROM activity_logs a LEFT JOIN users u ON u.id = a.user_id
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY a.id DESC
       LIMIT ${bind(limit + 1)}`,
      values,
    );

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    return {
      items: page.map((row) => ({
        id: String(row.id),
        userId: row.user_id,
        userEmail: row.user_email,
        action: row.action,
        targetType: row.target_type,
        targetId: row.target_id,
        ip: row.ip,
        userAgent: row.user_agent,
        metadata: row.metadata,
        createdAt: row.created_at,
      })),
      nextCursor: hasMore ? encodeCursor('adminActivity', [Number(page.at(-1).id)]) : null,
    };
  }
}

function escapeLike(text) {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function toAdminUser(row) {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    status: row.status,
    driveAccounts: row.drive_accounts,
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at,
  };
}
