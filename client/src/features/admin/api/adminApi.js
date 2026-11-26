import { httpClient } from '../../../shared/api/httpClient.js';

const compact = (params) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== ''));

/** Admin API. Every call is refused by the server unless the session belongs to an admin. */
export const adminApi = {
  stats: () => httpClient.get('/admin/stats').then((r) => r.data.data.stats),

  /** @param {{ q?: string, status?: string, role?: string, cursor?: string }} params */
  listUsers: (params) =>
    httpClient.get('/admin/users', { params: compact(params) }).then((r) => r.data.data),

  getUser: (id) => httpClient.get(`/admin/users/${id}`).then((r) => r.data.data),

  /** @param {string} id @param {{ status?: string, role?: string }} changes */
  updateUser: (id, changes) =>
    httpClient.patch(`/admin/users/${id}`, changes).then((r) => r.data.data),

  deleteUser: (id) => httpClient.delete(`/admin/users/${id}`).then(() => undefined),

  /** @param {{ userId?: string, action?: string, from?: string, to?: string, cursor?: string }} params */
  listActivity: (params) =>
    httpClient.get('/admin/activity', { params: compact(params) }).then((r) => r.data.data),
};
