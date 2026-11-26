const COLUMNS = 'id, type, title, body, data, read_at, created_at';

export class NotificationsRepository {
  #database;

  /** @param {{ database: import('../../db/database.js').Database }} deps */
  constructor({ database }) {
    this.#database = database;
  }

  async create({ userId, type, title, body, data }) {
    await this.#database.query(
      'INSERT INTO notifications (user_id, type, title, body, data) VALUES ($1, $2, $3, $4, $5)',
      [userId, type, title, body, JSON.stringify(data ?? {})],
    );
  }

  /**
   * True if the same kind of notification about the same subject was already sent recently —
   * used so e.g. "storage almost full" is not repeated on every 15-minute sync.
   */
  async existsSince({ userId, type, subjectId, since }) {
    const { rows } = await this.#database.query(
      `SELECT 1 FROM notifications
       WHERE user_id = $1 AND type = $2 AND data->>'subjectId' = $3 AND created_at >= $4
       LIMIT 1`,
      [userId, type, subjectId, since],
    );
    return rows.length > 0;
  }

  /** @returns {Promise<Notification[]>} newest first */
  async listForUser(userId, limit) {
    const { rows } = await this.#database.query(
      `SELECT ${COLUMNS} FROM notifications WHERE user_id = $1
       ORDER BY created_at DESC, id LIMIT $2`,
      [userId, limit],
    );
    return rows.map(toNotification);
  }

  async countUnread(userId) {
    const { rows } = await this.#database.query(
      'SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL',
      [userId],
    );
    return rows[0].n;
  }

  /** @returns {Promise<boolean>} false when the notification does not belong to the user */
  async markRead(id, userId) {
    const { rowCount } = await this.#database.query(
      `UPDATE notifications SET read_at = COALESCE(read_at, now())
       WHERE id = $1 AND user_id = $2`,
      [id, userId],
    );
    return rowCount === 1;
  }

  async markAllRead(userId) {
    await this.#database.query(
      'UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL',
      [userId],
    );
  }
}

function toNotification(row) {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    data: row.data,
    readAt: row.read_at,
    createdAt: row.created_at,
  };
}

/** @typedef {ReturnType<typeof toNotification>} Notification */
