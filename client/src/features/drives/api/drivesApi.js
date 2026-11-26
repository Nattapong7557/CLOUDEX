import { httpClient } from '../../../shared/api/httpClient.js';

/**
 * Backend API for linked Google Drive accounts.
 * @typedef {object} DriveAccount
 * @property {string} id
 * @property {string} email
 * @property {string} displayName
 * @property {'active'|'reauth_required'|'error'} status
 * @property {{ usedBytes: number | null, limitBytes: number | null }} quota
 * @property {string | null} lastSyncedAt
 * @property {string} connectedAt
 */
export const drivesApi = {
  /** @returns {Promise<DriveAccount[]>} */
  list: () => httpClient.get('/google-accounts').then((res) => res.data.data.accounts),

  /**
   * @param {{ loginHint?: string }} [options]
   * @returns {Promise<string>} Google consent URL
   */
  startConnect: (options = {}) =>
    httpClient
      .post('/google-accounts/connect', options)
      .then((res) => res.data.data.authorizationUrl),

  /** @param {string} accountId */
  disconnect: (accountId) =>
    httpClient.delete(`/google-accounts/${accountId}`).then(() => undefined),
};
