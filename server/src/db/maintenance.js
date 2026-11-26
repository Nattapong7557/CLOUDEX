/**
 * Data retention: how long each kind of record is kept. Keeping data longer than needed only adds
 * risk (more to leak) and cost (bigger tables, slower queries) — so expired data is deleted.
 *
 * Activity logs are kept the longest: an audit trail is only useful if it covers the period
 * someone might later need to investigate.
 */
export const RETENTION = Object.freeze({
  // Refresh tokens are deleted only once EXPIRED. A revoked-but-unexpired token must stay: if it
  // is presented again, that is how token theft (reuse) is detected.
  expiredSessionsGraceDays: 1,
  readNotificationsDays: 90,
  syncHistoryDays: 90,
  activityLogDays: 365,
});

/**
 * @param {{ database: import('./database.js').Database, logger: import('pino').Logger }} deps
 * @returns {() => Promise<Record<string, number>>} a task deleting expired data, returning counts
 */
export function createRetentionCleanup({ database, logger }) {
  const statements = {
    refreshTokens: [
      'DELETE FROM refresh_tokens WHERE expires_at < now() - make_interval(days => $1)',
      [RETENTION.expiredSessionsGraceDays],
    ],
    oauthStates: ['DELETE FROM oauth_states WHERE expires_at < now()', []],
    notifications: [
      `DELETE FROM notifications
       WHERE read_at IS NOT NULL AND created_at < now() - make_interval(days => $1)`,
      [RETENTION.readNotificationsDays],
    ],
    syncRuns: [
      `DELETE FROM sync_runs
       WHERE status <> 'running' AND started_at < now() - make_interval(days => $1)`,
      [RETENTION.syncHistoryDays],
    ],
    activityLogs: [
      'DELETE FROM activity_logs WHERE created_at < now() - make_interval(days => $1)',
      [RETENTION.activityLogDays],
    ],
  };

  return async function cleanup() {
    const deleted = {};
    for (const [name, [sql, params]] of Object.entries(statements)) {
      deleted[name] = (await database.query(sql, params)).rowCount;
    }
    if (Object.values(deleted).some((n) => n > 0)) logger.info({ deleted }, 'Retention cleanup');
    return deleted;
  };
}
