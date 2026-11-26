import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { authKeys } from '../../auth/hooks/useAuth.js';
import { settingsApi } from '../api/settingsApi.js';

export const settingsKeys = { mine: ['settings', 'mine'] };

export function useSettings() {
  return useQuery({ queryKey: settingsKeys.mine, queryFn: settingsApi.get });
}

export function useUpdateSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: settingsApi.update,
    // The server answers with the full, merged settings — put them straight into the cache.
    onSuccess: (settings) => queryClient.setQueryData(settingsKeys.mine, settings),
  });
}

/** Profile and password changes return the user — the navbar name updates immediately. */
function useUserMutation(mutationFn) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (user) => queryClient.setQueryData(authKeys.currentUser, user),
  });
}

export const useUpdateProfile = () => useUserMutation(settingsApi.updateProfile);
export const useChangePassword = () => useUserMutation(settingsApi.changePassword);
