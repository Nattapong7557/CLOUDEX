import { httpClient } from '../../../shared/api/httpClient.js';

/**
 * @typedef {object} AppNotification
 * @property {string} id
 * @property {'sync_failed'|'reauth_required'|'upload_succeeded'|'upload_failed'|'storage_almost_full'} type
 * @property {string} title
 * @property {string} body
 * @property {string | null} link  in-app path
 * @property {boolean} read
 * @property {string} createdAt
 */
export const notificationsApi = {
  /** @returns {Promise<{ items: AppNotification[], unreadCount: number }>} */
  list: () => httpClient.get('/notifications', { params: { limit: 20 } }).then((r) => r.data.data),
  markRead: (id) => httpClient.post(`/notifications/${id}/read`).then(() => undefined),
  markAllRead: () => httpClient.post('/notifications/read-all').then(() => undefined),
};
