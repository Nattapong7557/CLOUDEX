const TIB = 1024 ** 4;

/**
 * The largest storage a single person can buy (Google One 30 TB plan). A limit above this cannot
 * belong to one user — it is an organization's shared ("pooled") storage, e.g. a university
 * Google Workspace.
 *
 * Known limitation: Google's API has no explicit "pooled" flag. A small Workspace whose whole pool
 * is ≤ 30 TB is indistinguishable from a personal plan and is shown as personal storage.
 */
export const PERSONAL_PLAN_MAX_BYTES = 30 * TIB;

export const QuotaScope = Object.freeze({
  PERSONAL: 'personal',
  ORGANIZATION: 'organization',
  UNLIMITED: 'unlimited',
});

/**
 * Turns Google's raw numbers into what a USER should see.
 *
 * | scope        | usedBytes                    | limitBytes          |
 * |--------------|------------------------------|---------------------|
 * | personal     | all services (Drive+Gmail…)  | the user's plan     |
 * | organization | this user's own Drive files  | null — a % of the whole organization would be meaningless |
 * | unlimited    | all services                 | null                |
 *
 * @param {import('../../integrations/google/googleDriveApi.js').RawStorageQuota} raw
 * @returns {AccountQuota}
 */
export function toAccountQuota({ usageBytes, usageInDriveBytes, limitBytes }) {
  if (limitBytes === null) {
    return { scope: QuotaScope.UNLIMITED, usedBytes: usageBytes, limitBytes: null };
  }
  if (limitBytes > PERSONAL_PLAN_MAX_BYTES) {
    return { scope: QuotaScope.ORGANIZATION, usedBytes: usageInDriveBytes, limitBytes: null };
  }
  return { scope: QuotaScope.PERSONAL, usedBytes: usageBytes, limitBytes };
}

/**
 * @typedef {object} AccountQuota
 * @property {'personal'|'organization'|'unlimited'} scope
 * @property {number} usedBytes
 * @property {number | null} limitBytes  Only set when a meaningful per-user limit exists.
 */
