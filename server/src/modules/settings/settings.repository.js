export const NotificationType = Object.freeze({
  SYNC_FAILED: 'sync_failed',
  REAUTH_REQUIRED: 'reauth_required',
  UPLOAD_SUCCEEDED: 'upload_succeeded',
  UPLOAD_FAILED: 'upload_failed',
  STORAGE_ALMOST_FULL: 'storage_almost_full',
});

export const DEFAULT_SETTINGS = Object.freeze({
  autoSyncIntervalMinutes: 15,
  notificationPrefs: Object.freeze(
    Object.fromEntries(Object.values(NotificationType).map((type) => [type, true])),
  ),
});

/**
 * Per-user preferences. A row is only written once the user changes something; until then the
 * defaults apply — so there is never a "missing settings" state to handle.
 */
export class SettingsRepository {
  #database;

  /** @param {{ database: import('../../db/database.js').Database }} deps */
  constructor({ database }) {
    this.#database = database;
  }

  /** @returns {Promise<UserSettings>} */
  async get(userId) {
    const { rows } = await this.#database.query(
      'SELECT auto_sync_interval_minutes, notification_prefs FROM user_settings WHERE user_id = $1',
      [userId],
    );
    return rows[0] ? toSettings(rows[0]) : structuredClone(DEFAULT_SETTINGS);
  }

  /**
   * Creates or updates the row. Notification preferences are MERGED (jsonb `||`), so changing one
   * switch never resets the others.
   *
   * @param {string} userId
   * @param {{ autoSyncIntervalMinutes?: number, notificationPrefs?: Record<string, boolean> }} patch
   * @returns {Promise<UserSettings>}
   */
  async update(userId, { autoSyncIntervalMinutes, notificationPrefs }) {
    const { rows } = await this.#database.query(
      `INSERT INTO user_settings (user_id, auto_sync_interval_minutes, notification_prefs)
       VALUES ($1, COALESCE($2::int, $4::int), $5::jsonb || COALESCE($3::jsonb, '{}'::jsonb))
       ON CONFLICT (user_id) DO UPDATE SET
         -- Explicit casts: with two untyped parameters PostgreSQL would guess "text".
         auto_sync_interval_minutes = COALESCE($2::int, user_settings.auto_sync_interval_minutes),
         notification_prefs = user_settings.notification_prefs || COALESCE($3::jsonb, '{}'::jsonb)
       RETURNING auto_sync_interval_minutes, notification_prefs`,
      [
        userId,
        autoSyncIntervalMinutes ?? null,
        notificationPrefs ? JSON.stringify(notificationPrefs) : null,
        DEFAULT_SETTINGS.autoSyncIntervalMinutes,
        JSON.stringify(DEFAULT_SETTINGS.notificationPrefs),
      ],
    );
    return toSettings(rows[0]);
  }
}

function toSettings(row) {
  return {
    autoSyncIntervalMinutes: row.auto_sync_interval_minutes,
    notificationPrefs: { ...DEFAULT_SETTINGS.notificationPrefs, ...row.notification_prefs },
  };
}

/**
 * @typedef {{ autoSyncIntervalMinutes: number, notificationPrefs: Record<string, boolean> }} UserSettings
 */
