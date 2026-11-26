import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { authApi } from '../api/authApi.js';

/** Query keys live in one place so every hook reads/writes the same cache entry. */
export const authKeys = {
  currentUser: ['auth', 'currentUser'],
};

/**
 * The logged-in user, or `null` when nobody is logged in.
 * "Not logged in" is a normal state, not an error — so a 401 resolves to null.
 */
export function useCurrentUser() {
  return useQuery({
    queryKey: authKeys.currentUser,
    queryFn: async () => {
      try {
        return await authApi.me();
      } catch (error) {
        if (error.status === 401) return null;
        throw error;
      }
    },
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
}

/** Writes the user returned by login/register straight into the cache — no extra /me request. */
function useSessionMutation(mutationFn) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (user) => queryClient.setQueryData(authKeys.currentUser, user),
  });
}

export const useLogin = () => useSessionMutation(authApi.login);
export const useRegister = () => useSessionMutation(authApi.register);

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: authApi.logout,
    // Even if the request fails, the local session must end: drop every cached user-specific
    // query so the next person on this browser never sees the previous user's data.
    onSettled: () => {
      queryClient.clear();
      queryClient.setQueryData(authKeys.currentUser, null);
    },
  });
}
