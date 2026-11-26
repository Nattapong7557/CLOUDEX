import { httpClient } from '../../../shared/api/httpClient.js';

/**
 * @typedef {object} SyncRun
 * @property {string} id
 * @property {string} accountId
 * @property {'initial'|'manual'|'scheduled'} trigger
 * @property {'running'|'succeeded'|'failed'} status
 * @property {number} itemsChanged
 * @property {string | null} error
 * @property {string} startedAt
 * @property {string | null} finishedAt
 *
 * @typedef {object} AccountSyncStatus
 * @property {string} accountId
 * @property {string} email
 * @property {'active'|'reauth_required'|'error'} accountStatus
 * @property {boolean} isSyncing
 * @property {string | null} lastSyncedAt
 * @property {number} fileCount
 * @property {SyncRun | null} lastRun
 *
 * @typedef {{ accounts: AccountSyncStatus[], recentRuns: SyncRun[] }} SyncStatus
 */
export const syncApi = {
  /** @returns {Promise<string[]>} ids of accounts a sync was started for */
  syncAll: () => httpClient.post('/sync').then((res) => res.data.data.accountIds),

  /** @param {string} accountId */
  syncAccount: (accountId) =>
    httpClient.post(`/sync/accounts/${accountId}`).then((res) => res.data.data.accountIds),

  /** @returns {Promise<SyncStatus>} */
  status: () => httpClient.get('/sync/status').then((res) => res.data.data),
};
