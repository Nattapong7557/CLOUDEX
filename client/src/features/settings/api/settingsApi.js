import { httpClient } from '../../../shared/api/httpClient.js';

/**
 * @typedef {{ autoSyncIntervalMinutes: number, notificationPrefs: Record<string, boolean> }} UserSettings
 */
export const settingsApi = {
  /** @returns {Promise<UserSettings>} */
  get: () => httpClient.get('/me/settings').then((r) => r.data.data.settings),

  /** @param {Partial<UserSettings>} patch */
  update: (patch) => httpClient.patch('/me/settings', patch).then((r) => r.data.data.settings),

  /** @param {{ displayName: string }} profile */
  updateProfile: (profile) =>
    httpClient.patch('/me/profile', profile).then((r) => r.data.data.user),

  /** @param {{ currentPassword: string, newPassword: string }} input */
  changePassword: (input) => httpClient.post('/auth/password', input).then((r) => r.data.data.user),
};
