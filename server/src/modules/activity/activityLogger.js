/**
 * Every action that is recorded. A fixed list (rather than free text) keeps the log queryable and
 * makes it impossible to log a typo'd action name.
 */
export const AuditAction = Object.freeze({
  REGISTER: 'auth.register',
  LOGIN: 'auth.login',
  LOGIN_FAILED: 'auth.login_failed',
  LOGOUT: 'auth.logout',
  PASSWORD_CHANGED: 'auth.password_changed',
  PROFILE_UPDATED: 'user.profile_updated',
  SETTINGS_UPDATED: 'user.settings_updated',
  DRIVE_CONNECTED: 'drive.connected',
  DRIVE_DISCONNECTED: 'drive.disconnected',
  FILE_UPLOADED: 'file.uploaded',
  FILE_DOWNLOADED: 'file.downloaded',
  FILE_UPDATED: 'file.updated',
  FILE_TRASHED: 'file.trashed',
  FILE_RESTORED: 'file.restored',
  FILE_DELETED: 'file.deleted',
  ADMIN_USER_UPDATED: 'admin.user_updated',
  ADMIN_USER_DELETED: 'admin.user_deleted',
});

/** Metadata keys allowed into the log. Anything else (e.g. a file NAME) is dropped. */
const ALLOWED_METADATA_KEYS = new Set([
  'reason',
  'category',
  'sizeBytes',
  'renamed',
  'moved',
  'changed',
  'accountId',
  'status',
  'role',
]);

/**
 * Records who did what, from where, and when.
 *
 * PRIVACY (design rule: admins must never see users' files): only ids and coarse facts are stored.
 * Metadata goes through an allow-list, so a careless caller cannot leak a file name or a search
 * term into a log that administrators can read.
 *
 * Logging never blocks or breaks the request it describes: it runs in the background and its own
 * failures are only logged.
 */
export class ActivityLogger {
  #repository;
  #backgroundTasks;

  /**
   * @param {object} deps
   * @param {import('./activityLog.repository.js').ActivityLogRepository} deps.activityLogRepository
   * @param {import('../../core/backgroundTasks.js').BackgroundTasks} deps.backgroundTasks
   */
  constructor({ activityLogRepository, backgroundTasks }) {
    this.#repository = activityLogRepository;
    this.#backgroundTasks = backgroundTasks;
  }

  /**
   * @param {import('express').Request} req  source of IP, user agent and (by default) the user
   * @param {string} action  one of AuditAction
   * @param {{ userId?: string | null, targetType?: string, targetId?: string, metadata?: object }} [details]
   */
  record(req, action, { userId, targetType, targetId, metadata } = {}) {
    const entry = {
      userId: userId === undefined ? (req.user?.id ?? null) : userId,
      action,
      targetType,
      targetId,
      ip: req.ip,
      userAgent: req.get('user-agent')?.slice(0, 500),
      metadata: pickAllowed(metadata),
    };
    this.#backgroundTasks.run(`audit:${action}`, () => this.#repository.append(entry));
  }
}

function pickAllowed(metadata = {}) {
  return Object.fromEntries(
    Object.entries(metadata).filter(([key]) => ALLOWED_METADATA_KEYS.has(key)),
  );
}
