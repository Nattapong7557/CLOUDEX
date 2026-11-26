import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { driveKeys } from '../../drives/hooks/useDrives.js';
import { syncApi } from '../api/syncApi.js';

export const syncKeys = {
  status: ['sync', 'status'],
  requestedAt: ['sync', 'requestedAt'],
};

const POLL_INTERVAL_MS = 2000;
/** The server starts the job a moment AFTER answering 202 — keep polling briefly to catch it. */
const START_GRACE_MS = 8000;

/** True while any account is syncing (or a sync was requested a moment ago). */
export const isSyncActive = (status, requestedAt, now = Date.now()) =>
  Boolean(status?.accounts.some((a) => a.isSyncing)) ||
  (requestedAt !== undefined && now - requestedAt < START_GRACE_MS);

/**
 * Timestamp of the last "Sync" click, kept in the query cache so every component sees it, and
 * cleared automatically once the grace period is over (which also re-renders the UI).
 */
function useSyncRequestedAt() {
  const queryClient = useQueryClient();
  const { data: requestedAt } = useQuery({
    queryKey: syncKeys.requestedAt,
    queryFn: () => null,
    enabled: false,
    staleTime: Infinity,
  });

  useEffect(() => {
    if (!requestedAt) return undefined;
    const remaining = Math.max(0, START_GRACE_MS - (Date.now() - requestedAt));
    const timer = setTimeout(() => queryClient.setQueryData(syncKeys.requestedAt, null), remaining);
    return () => clearTimeout(timer);
  }, [requestedAt, queryClient]);

  return requestedAt ?? undefined;
}

/**
 * Sync status with smart polling: every 2 s while something is syncing, otherwise not at all.
 * When syncing finishes, the account list (quota, last sync time) is refreshed automatically.
 *
 * @returns {import('@tanstack/react-query').UseQueryResult<import('../api/syncApi.js').SyncStatus> & { isBusy: boolean }}
 */
export function useSyncStatus() {
  const queryClient = useQueryClient();
  const requestedAt = useSyncRequestedAt();
  const query = useQuery({
    queryKey: syncKeys.status,
    queryFn: syncApi.status,
    refetchInterval: (q) =>
      isSyncActive(q.state.data, queryClient.getQueryData(syncKeys.requestedAt) ?? undefined)
        ? POLL_INTERVAL_MS
        : false,
  });

  const anySyncing = Boolean(query.data?.accounts.some((a) => a.isSyncing));
  const wasSyncingRef = useRef(anySyncing);
  useEffect(() => {
    if (wasSyncingRef.current && !anySyncing) {
      // A finished sync can change quotas, file lists, the dashboard and create notifications.
      for (const queryKey of [driveKeys.accounts, ['files'], ['dashboard'], ['notifications']]) {
        queryClient.invalidateQueries({ queryKey });
      }
    }
    wasSyncingRef.current = anySyncing;
  }, [anySyncing, queryClient]);

  return { ...query, isBusy: isSyncActive(query.data, requestedAt) };
}

/** @param {(accountId?: string) => Promise<string[]>} request */
function useSyncRequest(request) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: request,
    onSuccess: () => {
      queryClient.setQueryData(syncKeys.requestedAt, Date.now());
      return queryClient.invalidateQueries({ queryKey: syncKeys.status });
    },
  });
}

export const useSyncAll = () => useSyncRequest(() => syncApi.syncAll());
export const useSyncAccount = () => useSyncRequest((accountId) => syncApi.syncAccount(accountId));

/** Accounts that need the user's attention — shown as a badge in the sidebar. */
export const countSyncProblems = (status) =>
  status?.accounts.filter(
    (a) => a.accountStatus !== 'active' || (!a.isSyncing && a.lastRun?.status === 'failed'),
  ).length ?? 0;
