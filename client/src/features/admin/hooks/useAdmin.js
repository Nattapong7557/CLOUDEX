import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { adminApi } from '../api/adminApi.js';

export const adminKeys = {
  all: ['admin'],
  stats: ['admin', 'stats'],
  users: (params) => ['admin', 'users', params],
  user: (id) => ['admin', 'user', id],
  activity: (params) => ['admin', 'activity', params],
};

export const useAdminStats = () => useQuery({ queryKey: adminKeys.stats, queryFn: adminApi.stats });

export function useAdminUsers(params) {
  return useInfiniteQuery({
    queryKey: adminKeys.users(params),
    queryFn: ({ pageParam }) => adminApi.listUsers({ ...params, cursor: pageParam }),
    initialPageParam: undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}

export const useAdminUser = (id) =>
  useQuery({
    queryKey: adminKeys.user(id),
    queryFn: () => adminApi.getUser(id),
    enabled: Boolean(id),
  });

export function useAdminActivity(params) {
  return useInfiniteQuery({
    queryKey: adminKeys.activity(params),
    queryFn: ({ pageParam }) => adminApi.listActivity({ ...params, cursor: pageParam }),
    initialPageParam: undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}

/** Any change to a user refreshes every admin view (lists, stats, activity). */
function useAdminMutation(mutationFn) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: adminKeys.all }),
  });
}

export const useUpdateUser = () =>
  useAdminMutation(({ id, changes }) => adminApi.updateUser(id, changes));
export const useDeleteUser = () => useAdminMutation((id) => adminApi.deleteUser(id));
