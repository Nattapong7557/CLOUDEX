/**
 * Append-only audit trail. Rows are never updated or deleted by the application.
 */
export class ActivityLogRepository {
  #database;

  /** @param {{ database: import('../../db/database.js').Database }} deps */
  constructor({ database }) {
    this.#database = database;
  }

  async append({ userId, action, targetType, targetId, ip, userAgent, metadata }) {
    await this.#database.query(
      `INSERT INTO activity_logs (user_id, action, target_type, target_id, ip, user_agent, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        userId ?? null,
        action,
        targetType ?? null,
        targetId ?? null,
        ip ?? null,
        userAgent ?? null,
        JSON.stringify(metadata ?? {}),
      ],
    );
  }
}
