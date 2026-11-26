import { useMutation, useQueryClient } from '@tanstack/react-query';

import { driveKeys } from '../../drives/hooks/useDrives.js';
import { fileOperationsApi } from '../api/fileOperationsApi.js';
import { fileKeys } from './useFiles.js';

/**
 * After any change, every file list (All Files, Recent, Trash, folders) and the account quotas
 * are refetched — simpler and less error-prone than patching each cached list by hand.
 */
function useFileMutation(mutationFn) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: fileKeys.all }),
        queryClient.invalidateQueries({ queryKey: driveKeys.accounts }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]),
  });
}

export const useUpdateFile = () =>
  useFileMutation(({ fileId, changes }) => fileOperationsApi.update(fileId, changes));
export const useTrashFile = () => useFileMutation((fileId) => fileOperationsApi.trash(fileId));
export const useRestoreFile = () => useFileMutation((fileId) => fileOperationsApi.restore(fileId));
export const useDeleteFile = () => useFileMutation((fileId) => fileOperationsApi.remove(fileId));
