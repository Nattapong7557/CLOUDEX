import { useMemo } from 'react';

import { useDriveAccounts } from './useDrives.js';

/**
 * Stable color index per linked account (its position in the account list), so an account has
 * the same color on My Drives, the Dashboard and every file list.
 * @returns {Map<string, number>} accountId → color index
 */
export function useAccountColors() {
  const { data: accounts } = useDriveAccounts();
  return useMemo(
    () => new Map((accounts ?? []).map((account, index) => [account.id, index])),
    [accounts],
  );
}
