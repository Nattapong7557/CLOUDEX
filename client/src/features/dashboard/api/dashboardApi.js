import { httpClient } from '../../../shared/api/httpClient.js';

export const dashboardKeys = { all: ['dashboard'], summary: ['dashboard', 'summary'] };

/**
 * @typedef {object} DashboardSummary
 * @property {{ files: number, folders: number, trashed: number, accounts: number, accountsNeedingAttention: number, storedBytes: number, lastSyncedAt: string | null }} totals
 * @property {Record<string, { count: number, bytes: number }>} byCategory
 * @property {import('../../files/api/filesApi.js').DriveFileItem[]} recentFiles
 */
export const dashboardApi = {
  /** @returns {Promise<DashboardSummary>} */
  summary: () => httpClient.get('/dashboard/summary').then((r) => r.data.data),
};
