import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { notificationsApi } from '../api/notificationsApi.js';

export const notificationKeys = { all: ['notifications'] };

/** Polled once a minute, and refreshed immediately after a sync finishes (see useSyncStatus). */
export function useNotifications() {
  return useQuery({
    queryKey: notificationKeys.all,
    queryFn: notificationsApi.list,
    refetchInterval: 60 * 1000,
  });
}

function useNotificationMutation(mutationFn) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}

export const useMarkNotificationRead = () => useNotificationMutation(notificationsApi.markRead);
export const useMarkAllNotificationsRead = () =>
  useNotificationMutation(notificationsApi.markAllRead);
