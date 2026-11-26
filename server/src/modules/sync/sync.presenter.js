import { z } from '../../docs/zod.js';

const iso = (date) => (date ? date.toISOString() : null);

export const SyncRunSchema = z
  .object({
    id: z.uuid(),
    accountId: z.uuid(),
    trigger: z.enum(['initial', 'manual', 'scheduled']),
    status: z.enum(['running', 'succeeded', 'failed']),
    itemsChanged: z.number().int(),
    error: z
      .string()
      .nullable()
      .openapi({ description: 'GOOGLE_REAUTH_REQUIRED | SYNC_FAILED | INTERRUPTED' }),
    startedAt: z.iso.datetime(),
    finishedAt: z.iso.datetime().nullable(),
  })
  .openapi('SyncRun');

export const AccountSyncStatusSchema = z
  .object({
    accountId: z.uuid(),
    email: z.email(),
    accountStatus: z.enum(['active', 'reauth_required', 'error']),
    isSyncing: z.boolean(),
    lastSyncedAt: z.iso.datetime().nullable(),
    fileCount: z.number().int(),
    lastRun: SyncRunSchema.nullable(),
  })
  .openapi('AccountSyncStatus');

export const SyncStatusResponseSchema = z.object({
  data: z.object({
    accounts: z.array(AccountSyncStatusSchema),
    recentRuns: z.array(SyncRunSchema),
  }),
});

/** @param {import('./syncRuns.repository.js').SyncRun} run */
export function toPublicRun(run) {
  return {
    id: run.id,
    accountId: run.accountId,
    trigger: run.trigger,
    status: run.status,
    itemsChanged: run.itemsChanged,
    error: run.errorMessage,
    startedAt: run.startedAt.toISOString(),
    finishedAt: iso(run.finishedAt),
  };
}

/** @param {Awaited<ReturnType<import('./sync.service.js').SyncService['getStatus']>>} status */
export function toPublicSyncStatus({ accounts, latestRuns, fileCounts, recentRuns }) {
  return {
    accounts: accounts.map((account) => {
      const lastRun = latestRuns.get(account.id) ?? null;
      return {
        accountId: account.id,
        email: account.email,
        accountStatus: account.status,
        isSyncing: lastRun?.status === 'running',
        lastSyncedAt: iso(account.lastSyncedAt),
        fileCount: fileCounts.get(account.id) ?? 0,
        lastRun: lastRun ? toPublicRun(lastRun) : null,
      };
    }),
    recentRuns: recentRuns.map(toPublicRun),
  };
}
