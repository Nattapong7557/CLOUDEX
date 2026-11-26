import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { drivesApi } from '../api/drivesApi.js';

export const driveKeys = {
  accounts: ['drives', 'accounts'],
};

export function useDriveAccounts() {
  return useQuery({ queryKey: driveKeys.accounts, queryFn: drivesApi.list });
}

/**
 * Starts the Google OAuth flow. On success the WHOLE page navigates to Google (not a popup, not an
 * iframe — Google forbids embedding its consent screen, and a full redirect is the most reliable).
 *
 * @param {{ navigate?: (url: string) => void }} [options]  Injectable for tests.
 */
export function useConnectDrive({ navigate = (url) => window.location.assign(url) } = {}) {
  return useMutation({
    mutationFn: drivesApi.startConnect,
    onSuccess: (authorizationUrl) => navigate(authorizationUrl),
  });
}

export function useDisconnectDrive() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: drivesApi.disconnect,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: driveKeys.accounts }),
  });
}
